import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Link } from "expo-router";
import { useAuth } from "@/lib/auth-context";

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
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.header}>
            <Image
              source={require("@/assets/images/logo-dark.png")}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={styles.subtitle}>Create your DoneAsap workspace</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Get started free</Text>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <Text style={styles.label}>FULL NAME</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Jane Banda"
              placeholderTextColor="#64748B"
              style={styles.input}
            />

            <Text style={styles.label}>BUSINESS / COMPANY NAME</Text>
            <TextInput
              value={companyName}
              onChangeText={setCompanyName}
              placeholder="Acme Retail Studio"
              placeholderTextColor="#64748B"
              style={styles.input}
            />

            <Text style={styles.label}>WORK EMAIL</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@company.com"
              placeholderTextColor="#64748B"
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
            />

            <Text style={styles.label}>PASSWORD</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="At least 6 characters"
              placeholderTextColor="#64748B"
              secureTextEntry
              style={styles.input}
            />

            <Pressable
              onPress={handleSignup}
              disabled={submitting}
              style={({ pressed }) => [
                styles.button,
                (pressed || submitting) && styles.buttonDisabled,
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#040508" />
              ) : (
                <Text style={styles.buttonText}>Create Workspace</Text>
              )}
            </Pressable>

            <View style={styles.footerRow}>
              <Text style={styles.footerText}>Already have an account? </Text>
              <Link href="/login" style={styles.footerLink}>
                Sign in
              </Link>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#040508" },
  container: { flexGrow: 1, justifyContent: "center", padding: 24 },
  header: { alignItems: "center", marginBottom: 24 },
  logo: { width: 170, height: 40, marginBottom: 8 },
  subtitle: { color: "#94A3B8", fontSize: 13 },
  card: {
    backgroundColor: "#0C101A",
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  cardTitle: { color: "#F8FAFC", fontSize: 20, fontWeight: "800", marginBottom: 14 },
  label: {
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.8,
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    backgroundColor: "#06080F",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: "#F8FAFC",
    fontSize: 15,
  },
  button: {
    backgroundColor: "#FACC15",
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 22,
  },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: "#040508", fontWeight: "800", fontSize: 15 },
  errorBox: {
    backgroundColor: "rgba(239,68,68,0.12)",
    borderColor: "rgba(239,68,68,0.35)",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  errorText: { color: "#FCA5A5", fontSize: 13 },
  footerRow: { flexDirection: "row", justifyContent: "center", marginTop: 18 },
  footerText: { color: "#94A3B8", fontSize: 13 },
  footerLink: { color: "#FACC15", fontSize: 13, fontWeight: "700" },
});
