import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Link } from "expo-router";
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  WifiOff,
  ArrowRight,
} from "lucide-react-native";
import { useAuth } from "@/lib/auth-context";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  LiquidScreen,
} from "@/components/liquid-glass";

export default function LoginScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async () => {
    setError(null);
    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await login(email.trim(), password);
      if (!res.ok) {
        setError(res.error || "Invalid credentials.");
      }
    } catch {
      setError("Network error. Check your internet connection.");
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
          {/* Brand Hero */}
          <View style={styles.header}>
            <GlassCard variant="accent" radius={24} style={styles.iconBadge}>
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
            <Text style={styles.subtitle}>
              Offline-first POS, CRM &amp; AI Business OS
            </Text>

            <View style={styles.trustRow}>
              <View style={styles.trustPill}>
                <WifiOff size={11} color={GlassColors.success} />
                <Text style={styles.trustText}>Offline POS</Text>
              </View>
              <View style={styles.trustPill}>
                <Sparkles size={11} color={GlassColors.accent} />
                <Text style={styles.trustText}>AI Agents</Text>
              </View>
              <View style={styles.trustPill}>
                <ShieldCheck size={11} color={GlassColors.sky} />
                <Text style={styles.trustText}>Cloud Sync</Text>
              </View>
            </View>
          </View>

          {/* Liquid Glass Form Card */}
          <GlassCard radius={30} style={styles.card}>
            <Text style={styles.cardTitle}>Welcome back</Text>
            <Text style={styles.cardDesc}>Sign in to sync your DoneAsap workspace</Text>

            {error ? (
              <GlassCard variant="danger" radius={14} style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </GlassCard>
            ) : null}

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Mail size={11} color={GlassColors.textMuted} />
                <Text style={styles.label}>EMAIL ADDRESS</Text>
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
                  placeholder="••••••••"
                  secureTextEntry={!showPassword}
                  autoComplete="password"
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

            <View style={styles.forgotRow}>
              <Link href="/forgot-password" style={styles.footerLink}>
                Forgot password?
              </Link>
            </View>

            <GlassButton
              onPress={handleLogin}
              disabled={submitting}
              style={{ marginTop: 18 }}
            >
              {submitting ? (
                <ActivityIndicator color={GlassColors.accentDark} />
              ) : (
                <>
                  <Text style={styles.buttonText}>Sign In</Text>
                  <ArrowRight size={16} color={GlassColors.accentDark} />
                </>
              )}
            </GlassButton>

            <View style={styles.footerRow}>
              <Text style={styles.footerText}>New to DoneAsap? </Text>
              <Link href="/signup" style={styles.footerLink}>
                Create account
              </Link>
            </View>
          </GlassCard>
        </ScrollView>
      </KeyboardAvoidingView>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 20, paddingVertical: 24 },
  header: { alignItems: "center", marginBottom: 22 },
  iconBadge: {
    width: 64,
    height: 64,
    alignItems: "center",
    justifyContent: "center",
    padding: 10,
    marginBottom: 12,
  },
  appIcon: { width: 42, height: 42, borderRadius: 11 },
  logo: { width: 158, height: 36, marginBottom: 6 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 13, textAlign: "center" },
  trustRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 12,
    flexWrap: "wrap",
  },
  trustPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.11)",
  },
  trustText: { color: GlassColors.textSecondary, fontSize: 11, fontWeight: "700" },
  card: { padding: 22 },
  cardTitle: {
    color: GlassColors.text,
    fontSize: 23,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  cardDesc: {
    color: GlassColors.textSecondary,
    fontSize: 12.5,
    marginTop: 3,
    marginBottom: 14,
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
  forgotRow: { alignItems: "flex-end", marginTop: 10 },
  buttonText: { color: GlassColors.accentDark, fontWeight: "800", fontSize: 15 },
  errorBox: { padding: 12, marginBottom: 8 },
  errorText: { color: GlassColors.danger, fontSize: 13 },
  footerRow: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 18,
  },
  footerText: { color: GlassColors.textSecondary, fontSize: 13 },
  footerLink: { color: GlassColors.accent, fontSize: 13, fontWeight: "700" },
});
