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
import { apiFetch } from "@/lib/api";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  LiquidScreen,
} from "@/components/liquid-glass";

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    setSentMessage(null);
    if (!email.trim() || !email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message?: string }>("/api/auth/forgot-password", {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      if (!res.ok) {
        setError(res.error || "Could not send password reset email.");
      } else {
        setSentMessage(
          res.data?.message ||
            "If an account exists for this email, a password reset link has been sent."
        );
      }
    } catch {
      setError("Network error. Please check your internet connection.");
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
        >
          <View style={styles.header}>
            <Image
              source={require("@/assets/images/logo-dark.png")}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={styles.subtitle}>Reset your workspace password</Text>
          </View>

          <GlassCard radius={28} style={styles.card}>
            <Text style={styles.cardTitle}>Forgot Password</Text>
            <Text style={styles.helpText}>
              Enter the email linked to your DoneAsap account and we&apos;ll send a secure reset link.
            </Text>

            {error ? (
              <GlassCard variant="danger" radius={14} style={styles.msgBox}>
                <Text style={styles.errorText}>{error}</Text>
              </GlassCard>
            ) : null}

            {sentMessage ? (
              <GlassCard variant="success" radius={14} style={styles.msgBox}>
                <Text style={styles.successText}>{sentMessage}</Text>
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

            <GlassButton
              onPress={handleSubmit}
              disabled={submitting}
              style={{ marginTop: 20 }}
            >
              {submitting ? (
                <ActivityIndicator color={GlassColors.accentDark} />
              ) : (
                <Text style={styles.buttonText}>Send Reset Link</Text>
              )}
            </GlassButton>

            <View style={styles.footerRow}>
              <Link href="/login" style={styles.footerLink}>
                ← Back to Sign In
              </Link>
            </View>
          </GlassCard>
        </ScrollView>
      </KeyboardAvoidingView>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: "center", padding: 24 },
  header: { alignItems: "center", marginBottom: 24 },
  logo: { width: 170, height: 40, marginBottom: 10 },
  subtitle: { color: GlassColors.textMuted, fontSize: 13 },
  card: { padding: 24 },
  cardTitle: { color: GlassColors.text, fontSize: 20, fontWeight: "800", marginBottom: 6 },
  helpText: { color: GlassColors.textMuted, fontSize: 13, lineHeight: 19, marginBottom: 14 },
  label: {
    color: GlassColors.textMuted,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.8,
    marginBottom: 6,
    marginTop: 8,
  },
  msgBox: { padding: 12, marginBottom: 10 },
  errorText: { color: "#FCA5A5", fontSize: 13 },
  successText: { color: "#6EE7B7", fontSize: 13 },
  buttonText: { color: GlassColors.accentDark, fontWeight: "800", fontSize: 15 },
  footerRow: { alignItems: "center", marginTop: 18 },
  footerLink: { color: GlassColors.accent, fontSize: 13, fontWeight: "700" },
});
