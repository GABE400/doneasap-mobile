import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import {
  Building2,
  Save,
  X,
  WifiOff,
  CreditCard,
  Plug,
  Mail,
} from "lucide-react-native";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  GlassPill,
  LiquidScreen,
} from "@/components/liquid-glass";

const CURRENCY_PRESETS = ["USD", "ZMW", "ZAR", "KES", "NGN", "GBP", "EUR"] as const;

interface OrgBranding {
  name?: string;
  website?: string;
  country?: string;
  tax_id?: string;
  tax_id_label?: string;
  is_vat_registered?: boolean;
  address?: string;
  base_currency?: string;
  default_tax_rate?: number;
}

export default function SettingsScreen() {
  const router = useRouter();
  const { isOnline, refreshBilling } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [country, setCountry] = useState("");
  const [address, setAddress] = useState("");
  const [baseCurrency, setBaseCurrency] = useState("USD");
  const [taxIdLabel, setTaxIdLabel] = useState("TPIN / Tax ID");
  const [taxId, setTaxId] = useState("");
  const [defaultTaxRate, setDefaultTaxRate] = useState("0");
  const [isVatRegistered, setIsVatRegistered] = useState(false);

  const loadSettings = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ organization?: OrgBranding }>("/api/settings/branding");
      if (res.ok && res.data?.organization) {
        const org = res.data.organization;
        setName(org.name || "");
        setWebsite(org.website || "");
        setCountry(org.country || "");
        setAddress(org.address || "");
        setBaseCurrency((org.base_currency || "USD").toUpperCase());
        setTaxIdLabel(org.tax_id_label || "Tax ID");
        setTaxId(org.tax_id || "");
        setDefaultTaxRate(String(org.default_tax_rate ?? 0));
        setIsVatRegistered(Boolean(org.is_vat_registered));
      }
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async () => {
    if (!isOnline) {
      Alert.alert("Offline", "Reconnect to the internet to update workspace settings.");
      return;
    }
    if (!name.trim()) {
      Alert.alert("Business Name Required", "Please enter your workspace or company name.");
      return;
    }
    const parsedTax = Number(defaultTaxRate.replace(/[^0-9.]/g, ""));
    setSaving(true);
    try {
      const res = await apiFetch("/api/settings/branding", {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim(),
          website: website.trim(),
          country: country.trim(),
          address: address.trim(),
          base_currency: baseCurrency.trim().toUpperCase() || "USD",
          tax_id_label: taxIdLabel.trim() || "Tax ID",
          tax_id: taxId.trim(),
          default_tax_rate: Number.isFinite(parsedTax) ? parsedTax : 0,
          is_vat_registered: isVatRegistered,
        }),
      });
      if (!res.ok) {
        Alert.alert("Save Failed", res.error || "Could not update workspace settings.");
        return;
      }
      await refreshBilling().catch(() => {});
      Alert.alert("Settings Saved", "Your workspace branding, currency, and tax profile are updated.");
    } finally {
      setSaving(false);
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
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.topRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title} numberOfLines={1}>
                Workspace Settings
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                Branding, Base Currency, Tax Profile &amp; Links
              </Text>
            </View>
            <GlassPill onPress={() => router.back()} style={styles.closePill}>
              <X size={16} color={GlassColors.text} />
            </GlassPill>
          </View>

          {/* Quick Links to Connected Modules */}
          <View style={styles.quickRow}>
            <GlassPill
              variant="accent"
              onPress={() => router.push("/integrations")}
              style={styles.quickPill}
            >
              <Plug size={13} color={GlassColors.accent} />
              <Text style={styles.quickPillText}>Composio Apps</Text>
            </GlassPill>
            <GlassPill
              onPress={() => router.push("/email-dispatch")}
              style={styles.quickPill}
            >
              <Mail size={13} color={GlassColors.sky} />
              <Text style={[styles.quickPillText, { color: GlassColors.text }]}>Email Dispatch</Text>
            </GlassPill>
            <GlassPill
              onPress={() => router.push("/billing")}
              style={styles.quickPill}
            >
              <CreditCard size={13} color={GlassColors.success} />
              <Text style={[styles.quickPillText, { color: GlassColors.text }]}>Billing</Text>
            </GlassPill>
          </View>

          {!isOnline ? (
            <GlassCard variant="warning" style={styles.offlineCard}>
              <WifiOff size={22} color={GlassColors.warning} />
              <Text style={styles.offlineTitle}>Internet Required</Text>
              <Text style={styles.offlineText}>
                Reconnect to view or update your DoneAsap workspace branding and tax settings.
              </Text>
            </GlassCard>
          ) : loading ? (
            <ActivityIndicator color={GlassColors.accent} style={{ marginTop: 40 }} />
          ) : (
            <>
              <GlassCard style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.iconOrb}>
                    <Building2 size={15} color={GlassColors.accent} />
                  </View>
                  <Text style={styles.cardTitle}>Business Identity</Text>
                </View>

                <Text style={styles.label}>COMPANY / WORKSPACE NAME *</Text>
                <GlassInput
                  value={name}
                  onChangeText={setName}
                  placeholder="DoneAsap Agency Ltd"
                />

                <Text style={styles.label}>WEBSITE</Text>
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
                  placeholder="e.g. Zambia, South Africa, United States"
                />

                <Text style={styles.label}>BUSINESS ADDRESS</Text>
                <GlassInput
                  value={address}
                  onChangeText={setAddress}
                  placeholder="Street, City, Postal Code"
                  multiline
                  style={{ minHeight: 68, textAlignVertical: "top" }}
                />
              </GlassCard>

              <GlassCard style={styles.card}>
                <Text style={styles.cardTitle}>Currency &amp; Tax Profile</Text>
                <Text style={styles.label}>BASE CURRENCY</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsRow}
                >
                  {CURRENCY_PRESETS.map((code) => {
                    const active = baseCurrency === code;
                    return (
                      <Pressable
                        key={code}
                        onPress={() => setBaseCurrency(code)}
                        style={[styles.chip, active && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {code}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <View style={styles.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.switchTitle}>VAT / Tax Registered</Text>
                    <Text style={styles.switchSub}>
                      Show Tax ID &amp; default tax rate on invoices &amp; quotes
                    </Text>
                  </View>
                  <Switch
                    value={isVatRegistered}
                    onValueChange={setIsVatRegistered}
                    trackColor={{ false: "rgba(255,255,255,0.14)", true: GlassColors.accent }}
                    thumbColor={isVatRegistered ? GlassColors.accentDark : "#E5E7EB"}
                  />
                </View>

                <Text style={styles.label}>TAX ID LABEL (E.G. TPIN, VAT, EIN)</Text>
                <GlassInput
                  value={taxIdLabel}
                  onChangeText={setTaxIdLabel}
                  placeholder="TPIN"
                />

                <Text style={styles.label}>TAX REGISTRATION NUMBER</Text>
                <GlassInput
                  value={taxId}
                  onChangeText={setTaxId}
                  placeholder="e.g. 1004567890"
                />

                <Text style={styles.label}>DEFAULT TAX RATE (%)</Text>
                <GlassInput
                  value={defaultTaxRate}
                  onChangeText={setDefaultTaxRate}
                  placeholder="16"
                  keyboardType="decimal-pad"
                />
              </GlassCard>

              <GlassButton onPress={handleSave} disabled={saving}>
                {saving ? (
                  <ActivityIndicator color={GlassColors.accentDark} />
                ) : (
                  <>
                    <Save size={15} color={GlassColors.accentDark} />
                    <Text style={styles.saveText}>Save Workspace Settings</Text>
                  </>
                )}
              </GlassButton>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 36, gap: 14 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  title: { color: GlassColors.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 12.5, marginTop: 2 },
  closePill: { width: 36, height: 36, paddingHorizontal: 0, paddingVertical: 0 },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  quickPill: { paddingHorizontal: 12, paddingVertical: 8 },
  quickPillText: { color: GlassColors.accent, fontSize: 12, fontWeight: "700" },
  offlineCard: { padding: 22, alignItems: "center", gap: 8 },
  offlineTitle: { color: GlassColors.warning, fontSize: 15, fontWeight: "800" },
  offlineText: { color: GlassColors.textSecondary, fontSize: 12.5, textAlign: "center", lineHeight: 18 },
  card: { padding: 16, gap: 10 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 2 },
  iconOrb: {
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: "rgba(250, 204, 21, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.34)",
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { color: GlassColors.text, fontSize: 16, fontWeight: "800" },
  label: {
    color: GlassColors.textMuted,
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.9,
    marginTop: 2,
  },
  chipsRow: { gap: 8, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  chipActive: { backgroundColor: GlassColors.accent, borderColor: GlassColors.accent },
  chipText: { color: GlassColors.textSecondary, fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
  },
  switchTitle: { color: GlassColors.text, fontSize: 14, fontWeight: "700" },
  switchSub: { color: GlassColors.textMuted, fontSize: 11.5, marginTop: 2 },
  saveText: { color: GlassColors.accentDark, fontSize: 15, fontWeight: "800" },
});
