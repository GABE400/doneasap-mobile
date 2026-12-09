import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Link } from "expo-router";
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
          <View style={styles.header}>
            <Image
              source={require("@/assets/images/logo-dark.png")}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={styles.subtitle}>
              Offline-first POS, CRM &amp; Business OS
            </Text>
          </View>

          <GlassCard radius={28} style={styles.card}>
            <Text style={styles.cardTitle}>Sign in to your workspace</Text>

            {error ? (
              <GlassCard variant="danger" radius={14} style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </GlassCard>
            ) : null}

            <Text style={styles.label}>EMAIL ADDRESS</Text>
            <GlassInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@company.com"
              autoCapitalize="none"
              keyboardType="email-address"
            />

            <Text style={styles.label}>PASSWORD</Text>
            <GlassInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              secureTextEntry
            />

            <GlassButton
              onPress={handleLogin}
              disabled={submitting}
              style={{ marginTop: 22 }}
            >
              {submitting ? (
                <ActivityIndicator color={GlassColors.accentDark} />
              ) : (
                <Text style={styles.buttonText}>Sign In</Text>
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
  header: { alignItems: "center", marginBottom: 24 },
  logo: { width: 160, height: 38, marginBottom: 10 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 13, textAlign: "center" },
  card: {
    padding: 22,
  },
  cardTitle: {
    color: GlassColors.text,
    fontSize: 21,
    fontWeight: "800",
    letterSpacing: -0.3,
    marginBottom: 16,
  },
  label: {
    color: GlassColors.textMuted,
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.9,
    marginBottom: 6,
    marginTop: 12,
  },
  buttonText: { color: GlassColors.accentDark, fontWeight: "800", fontSize: 15 },
  errorBox: {
    padding: 12,
    marginBottom: 8,
  },
  errorText: { color: GlassColors.danger, fontSize: 13 },
  footerRow: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 18,
  },
  footerText: { color: GlassColors.textSecondary, fontSize: 13 },
  footerLink: { color: GlassColors.accent, fontSize: 13, fontWeight: "700" },
});
