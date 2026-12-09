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

export default function SignupScreen() {
  const { signup } = useAuth();
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
            <Image
              source={require("@/assets/images/logo-dark.png")}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={styles.subtitle}>Create your DoneAsap workspace</Text>
          </View>

          <GlassCard radius={28} style={styles.card}>
            <Text style={styles.cardTitle}>Get started free</Text>

            {error ? (
              <GlassCard variant="danger" radius={14} style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </GlassCard>
            ) : null}

            <Text style={styles.label}>FULL NAME</Text>
            <GlassInput
              value={name}
              onChangeText={setName}
              placeholder="Jane Banda"
            />

            <Text style={styles.label}>BUSINESS / COMPANY NAME</Text>
            <GlassInput
              value={companyName}
              onChangeText={setCompanyName}
              placeholder="Acme Retail Studio"
            />

            <Text style={styles.label}>WORK EMAIL</Text>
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
              placeholder="At least 6 characters"
              secureTextEntry
            />

            <GlassButton
              onPress={handleSignup}
              disabled={submitting}
              style={{ marginTop: 22 }}
            >
              {submitting ? (
                <ActivityIndicator color={GlassColors.accentDark} />
              ) : (
                <Text style={styles.buttonText}>Create Workspace</Text>
              )}
            </GlassButton>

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
  container: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 20, paddingVertical: 24 },
  header: { alignItems: "center", marginBottom: 20 },
  logo: { width: 160, height: 38, marginBottom: 8 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 13, textAlign: "center" },
  card: {
    padding: 22,
  },
  cardTitle: {
    color: GlassColors.text,
    fontSize: 21,
    fontWeight: "800",
    letterSpacing: -0.3,
    marginBottom: 14,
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
  footerRow: { flexDirection: "row", justifyContent: "center", marginTop: 18 },
  footerText: { color: GlassColors.textSecondary, fontSize: 13 },
  footerLink: { color: GlassColors.accent, fontSize: 13, fontWeight: "700" },
});
