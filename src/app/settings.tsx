import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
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
  AlertTriangle,
  Bell,
  Building2,
  Save,
  Star,
  X,
  WifiOff,
  CreditCard,
  Plug,
  Mail,
  User,
  Lock,
  LogOut,
  KeyRound,
  Trash2,
} from "lucide-react-native";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  GlassPill,
  GlassSheet,
  LiquidScreen,
} from "@/components/liquid-glass";
import { RatingModal, StarRow } from "@/components/rating-modal";
import {
  getNotificationPermissionState,
  getPushPreferenceEnabled,
  getStoredPushToken,
  registerForPushNotificationsAsync,
  sendLocalTestNotificationAsync,
  unregisterPushTokenAsync,
  type PushPermissionState,
} from "@/lib/notifications";
import { getLastSubmittedRating } from "@/lib/reviews";

const CURRENCY_PRESETS = ["USD", "ZMW", "ZAR", "KES", "NGN", "GBP", "EUR"] as const;
const AI_PROVIDERS = [
  { id: "openrouter", label: "OpenRouter" },
  { id: "openai", label: "OpenAI" },
  { id: "anthropic", label: "Anthropic" },
  { id: "google", label: "Gemini" },
] as const;

interface AiKeyItem {
  id: string;
  provider: string;
  default_model?: string | null;
  key_hint?: string | null;
  is_active?: boolean;
}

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

interface UserProfile {
  name?: string;
  email?: string;
  jobTitle?: string;
  department?: string;
  phone?: string;
  birthday?: string;
  orgRole?: string;
}

export default function SettingsScreen() {
  const router = useRouter();
  const { user, isOnline, refreshUser, refreshBilling, logout, deleteAccount } = useAuth();
  const [section, setSection] = useState<"profile" | "workspace" | "ai">("profile");
  const [loading, setLoading] = useState(isOnline);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [savingWorkspace, setSavingWorkspace] = useState(false);

  // Permanent Account Deletion modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);

  // BYOK AI Keys
  const [aiKeys, setAiKeys] = useState<AiKeyItem[]>([]);
  const [aiProvider, setAiProvider] = useState<string>("openrouter");
  const [aiApiKey, setAiApiKey] = useState("");
  const [aiModel, setAiModel] = useState("");
  const [savingKey, setSavingKey] = useState(false);

  // Profile fields
  const [fullName, setFullName] = useState(user?.name || "");
  const [jobTitle, setJobTitle] = useState("");
  const [department, setDepartment] = useState("");
  const [phone, setPhone] = useState("");
  const [birthday, setBirthday] = useState("");
  const [orgRole, setOrgRole] = useState(user?.role || "owner");

  // Password fields
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  // Push notifications & ratings
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushPermission, setPushPermission] = useState<PushPermissionState>("undetermined");
  const [pushToken, setPushToken] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [ratingModalVisible, setRatingModalVisible] = useState(false);
  const [selectedStars, setSelectedStars] = useState(5);
  const [lastSubmittedRating, setLastSubmittedRating] = useState<number | null>(null);

  // Workspace fields
  const [companyName, setCompanyName] = useState(user?.organizationName || "");
  const [website, setWebsite] = useState("");
  const [country, setCountry] = useState("");
  const [address, setAddress] = useState("");
  const [baseCurrency, setBaseCurrency] = useState((user?.baseCurrency || "USD").toUpperCase());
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
      const [profRes, orgRes, keysRes] = await Promise.all([
        apiFetch<{ profile?: UserProfile }>("/api/auth/profile"),
        apiFetch<{ organization?: OrgBranding }>("/api/settings/branding"),
        apiFetch<{ userKeys?: AiKeyItem[] }>("/api/ai/keys"),
      ]);
      if (keysRes.ok && Array.isArray(keysRes.data?.userKeys)) {
        setAiKeys(keysRes.data.userKeys);
      }
      if (profRes.ok && profRes.data?.profile) {
        const p = profRes.data.profile;
        setFullName(p.name || user?.name || "");
        setJobTitle(p.jobTitle || "");
        setDepartment(p.department || "");
        setPhone(p.phone || "");
        setBirthday(p.birthday || "");
        setOrgRole(p.orgRole || user?.role || "owner");
      }
      if (orgRes.ok && orgRes.data?.organization) {
        const org = orgRes.data.organization;
        setCompanyName(org.name || "");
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
  }, [isOnline, user?.name, user?.role]);

  useEffect(() => {
    let active = true;
    if (!isOnline) {
      return () => {
        active = false;
      };
    }
    Promise.all([
      apiFetch<{ profile?: UserProfile }>("/api/auth/profile"),
      apiFetch<{ organization?: OrgBranding }>("/api/settings/branding"),
      apiFetch<{ userKeys?: AiKeyItem[] }>("/api/ai/keys"),
    ])
      .then(([profRes, orgRes, keysRes]) => {
        if (!active) return;
        if (keysRes.ok && Array.isArray(keysRes.data?.userKeys)) {
          setAiKeys(keysRes.data.userKeys);
        }
        if (profRes.ok && profRes.data?.profile) {
          const p = profRes.data.profile;
          setFullName(p.name || user?.name || "");
          setJobTitle(p.jobTitle || "");
          setDepartment(p.department || "");
          setPhone(p.phone || "");
          setBirthday(p.birthday || "");
          setOrgRole(p.orgRole || user?.role || "owner");
        }
        if (orgRes.ok && orgRes.data?.organization) {
          const org = orgRes.data.organization;
          setCompanyName(org.name || "");
          setWebsite(org.website || "");
          setCountry(org.country || "");
          setAddress(org.address || "");
          setBaseCurrency((org.base_currency || "USD").toUpperCase());
          setTaxIdLabel(org.tax_id_label || "Tax ID");
          setTaxId(org.tax_id || "");
          setDefaultTaxRate(String(org.default_tax_rate ?? 0));
          setIsVatRegistered(Boolean(org.is_vat_registered));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOnline, user?.name, user?.role]);

  useEffect(() => {
    let active = true;
    (async () => {
      const [perm, pref, token, lastReview] = await Promise.all([
        getNotificationPermissionState(),
        getPushPreferenceEnabled(),
        getStoredPushToken(),
        getLastSubmittedRating(),
      ]);
      if (!active) return;
      setPushPermission(perm);
      setPushEnabled(perm === "granted" && pref);
      setPushToken(token);
      if (lastReview.rating) {
        setLastSubmittedRating(lastReview.rating);
        setSelectedStars(lastReview.rating);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleTogglePush = async (nextValue: boolean) => {
    setPushBusy(true);
    try {
      if (nextValue) {
        const res = await registerForPushNotificationsAsync({ requestPermission: true });
        setPushPermission(res.permission);
        setPushEnabled(res.permission === "granted");
        if (res.token) {
          setPushToken(res.token);
        }
        if (!res.ok && res.message) {
          Alert.alert(
            res.permission === "granted" ? "Push Setup Note" : "Notifications Disabled",
            res.message
          );
        } else if (res.ok && res.reason === "backend_error" && res.message) {
          Alert.alert("Push Token Ready", res.message);
        }
      } else {
        await unregisterPushTokenAsync({ disablePreference: true });
        setPushEnabled(false);
        setPushToken(null);
      }
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendTestPush = async () => {
    setTestingPush(true);
    try {
      const res = await sendLocalTestNotificationAsync();
      if (!res.ok) {
        Alert.alert("Notification Error", res.error || "Could not send test notification.");
      }
    } finally {
      setTestingPush(false);
    }
  };

  const handleOpenRatingWithStars = (stars: number) => {
    setSelectedStars(stars);
    setRatingModalVisible(true);
  };

  const handleSaveProfile = async () => {
    if (!isOnline) {
      Alert.alert("Offline", "Reconnect to update your profile.");
      return;
    }
    if (!fullName.trim()) {
      Alert.alert("Name Required", "Please enter your full name.");
      return;
    }
    setSavingProfile(true);
    try {
      const res = await apiFetch("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: fullName.trim(),
          jobTitle: jobTitle.trim(),
          department: department.trim(),
          phone: phone.trim(),
          birthday: birthday.trim() || null,
        }),
      });
      if (!res.ok) {
        Alert.alert("Save Failed", res.error || "Could not update profile.");
        return;
      }
      await refreshUser();
      Alert.alert("Profile Updated", "Your personal profile has been saved.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (!isOnline) {
      Alert.alert("Offline", "Reconnect to change your password.");
      return;
    }
    if (!currentPassword || newPassword.length < 8) {
      Alert.alert("Invalid Password", "Enter your current password and a new password (8+ chars).");
      return;
    }
    setSavingPassword(true);
    try {
      const res = await apiFetch<{ message?: string }>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (!res.ok) {
        Alert.alert("Password Error", res.error || "Could not update password.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      Alert.alert("Password Updated", res.data?.message || "Your password was updated.");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSaveWorkspace = async () => {
    if (!isOnline) {
      Alert.alert("Offline", "Reconnect to update workspace settings.");
      return;
    }
    if (!companyName.trim()) {
      Alert.alert("Business Name Required", "Please enter your workspace or company name.");
      return;
    }
    const parsedTax = Number(defaultTaxRate.replace(/[^0-9.]/g, ""));
    setSavingWorkspace(true);
    try {
      const res = await apiFetch("/api/settings/branding", {
        method: "PATCH",
        body: JSON.stringify({
          name: companyName.trim(),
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
      await Promise.all([refreshUser(), refreshBilling()]).catch(() => {});
      Alert.alert("Settings Saved", "Your workspace branding, currency, and tax profile are updated.");
    } finally {
      setSavingWorkspace(false);
    }
  };

  const handleAddAiKey = async () => {
    if (!isOnline) {
      Alert.alert("Offline", "Reconnect to add a BYOK AI key.");
      return;
    }
    if (!aiApiKey.trim()) {
      Alert.alert("API Key Required", "Paste your provider API key.");
      return;
    }
    setSavingKey(true);
    try {
      const res = await apiFetch("/api/ai/keys", {
        method: "POST",
        body: JSON.stringify({
          provider: aiProvider,
          apiKey: aiApiKey.trim(),
          defaultModel: aiModel.trim() || undefined,
          scope: "workspace",
        }),
      });
      if (!res.ok) {
        Alert.alert("Key Error", res.error || "Could not save AI key.");
        return;
      }
      setAiApiKey("");
      setAiModel("");
      await loadSettings();
      Alert.alert("BYOK Key Saved", "Your encrypted API key is active for unlimited BYOK runs.");
    } finally {
      setSavingKey(false);
    }
  };

  const handleDeleteAiKey = (item: AiKeyItem) => {
    Alert.alert(`Remove ${item.provider.toUpperCase()} key?`, "Switch back to platform AI credits?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          const res = await apiFetch(`/api/ai/keys/${item.id}`, { method: "DELETE" });
          if (!res.ok) {
            Alert.alert("Error", res.error || "Could not delete key.");
            return;
          }
          await loadSettings();
        },
      },
    ]);
  };

  const handleConfirmLogout = () => {
    Alert.alert(
      "Sign Out of DoneAsap?",
      "This will sign you out and clear cached offline records on this device.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Sign Out",
          style: "destructive",
          onPress: () => {
            void logout();
          },
        },
      ]
    );
  };

  const handleOpenDeleteAccount = () => {
    if (!isOnline) {
      Alert.alert("Internet Required", "Reconnect to the internet to permanently delete your account.");
      return;
    }
    setDeleteConfirmText("");
    setDeletePassword("");
    setDeleteModalOpen(true);
  };

  const handleConfirmDeleteAccount = async () => {
    if (!isOnline) {
      Alert.alert("Internet Required", "Reconnect to the internet to permanently delete your account.");
      return;
    }
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") {
      Alert.alert("Confirmation Required", 'Type "DELETE" in the confirmation box to proceed.');
      return;
    }
    if (!deletePassword.trim()) {
      Alert.alert("Password Required", "Enter your account password to permanently delete your account.");
      return;
    }
    setDeletingAccount(true);
    try {
      const res = await deleteAccount(deletePassword);
      if (!res.ok) {
        Alert.alert("Deletion Failed", res.error || "Could not delete account.");
        return;
      }
      setDeleteModalOpen(false);
      setDeleteConfirmText("");
      setDeletePassword("");
      Alert.alert(
        "Account Deleted",
        "Your DoneAsap account, workspace data, and local offline cache have been permanently removed."
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  const initials = (fullName || user?.email || "DA")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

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
                Profile &amp; Settings
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {user?.email}
              </Text>
            </View>
            <GlassPill onPress={() => router.back()} style={styles.closePill}>
              <X size={16} color={GlassColors.text} />
            </GlassPill>
          </View>

          {/* Profile / Workspace Switcher */}
          <GlassCard radius={999} style={styles.segmentRow}>
            <Pressable
              onPress={() => setSection("profile")}
              style={[styles.segmentBtn, section === "profile" && styles.segmentBtnActive]}
            >
              <User
                size={13}
                color={section === "profile" ? GlassColors.accentDark : GlassColors.textSecondary}
              />
              <Text
                style={[styles.segmentText, section === "profile" && styles.segmentTextActive]}
              >
                My Profile
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setSection("workspace")}
              style={[styles.segmentBtn, section === "workspace" && styles.segmentBtnActive]}
            >
              <Building2
                size={13}
                color={section === "workspace" ? GlassColors.accentDark : GlassColors.textSecondary}
              />
              <Text
                style={[styles.segmentText, section === "workspace" && styles.segmentTextActive]}
                numberOfLines={1}
              >
                Workspace
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setSection("ai")}
              style={[styles.segmentBtn, section === "ai" && styles.segmentBtnActive]}
            >
              <KeyRound
                size={13}
                color={section === "ai" ? GlassColors.accentDark : GlassColors.textSecondary}
              />
              <Text
                style={[styles.segmentText, section === "ai" && styles.segmentTextActive]}
                numberOfLines={1}
              >
                AI Keys
              </Text>
            </Pressable>
          </GlassCard>

          {/* Quick Links to Connected Modules */}
          <View style={styles.quickRow}>
            <GlassPill
              variant="accent"
              onPress={() => router.push("/billing")}
              style={styles.quickPill}
            >
              <CreditCard size={13} color={GlassColors.accent} />
              <Text style={styles.quickPillText}>Plan &amp; Billing</Text>
            </GlassPill>
            <GlassPill
              onPress={() => router.push("/integrations")}
              style={styles.quickPill}
            >
              <Plug size={13} color={GlassColors.violet} />
              <Text style={[styles.quickPillText, { color: GlassColors.text }]}>Composio</Text>
            </GlassPill>
            <GlassPill
              onPress={() => router.push("/email-dispatch")}
              style={styles.quickPill}
            >
              <Mail size={13} color={GlassColors.sky} />
              <Text style={[styles.quickPillText, { color: GlassColors.text }]}>Email</Text>
            </GlassPill>
          </View>

          {!isOnline ? (
            <GlassCard variant="warning" style={styles.offlineCard}>
              <WifiOff size={22} color={GlassColors.warning} />
              <Text style={styles.offlineTitle}>Offline Mode</Text>
              <Text style={styles.offlineText}>
                Reconnect to edit profile or workspace settings. You can still sign out below.
              </Text>
            </GlassCard>
          ) : loading ? (
            <ActivityIndicator color={GlassColors.accent} style={{ marginTop: 32 }} />
          ) : section === "profile" ? (
            <>
              {/* Profile Identity Banner */}
              <GlassCard style={styles.identityCard}>
                <View style={styles.avatarOrb}>
                  <Text style={styles.avatarText}>{initials}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.identityName} numberOfLines={1}>
                    {fullName || "DoneAsap User"}
                  </Text>
                  <Text style={styles.identityMeta} numberOfLines={1}>
                    {user?.email}
                  </Text>
                </View>
                <View style={styles.roleBadge}>
                  <Text style={styles.roleText}>{String(orgRole || "owner").toUpperCase()}</Text>
                </View>
              </GlassCard>

              {/* Personal Profile Form */}
              <GlassCard style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.iconOrb}>
                    <User size={15} color={GlassColors.accent} />
                  </View>
                  <Text style={styles.cardTitle}>Personal Profile</Text>
                </View>

                <Text style={styles.label}>FULL NAME *</Text>
                <GlassInput
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="Your full name"
                />

                <Text style={styles.label}>JOB TITLE</Text>
                <GlassInput
                  value={jobTitle}
                  onChangeText={setJobTitle}
                  placeholder="e.g. Founder & CEO"
                />

                <Text style={styles.label}>DEPARTMENT</Text>
                <GlassInput
                  value={department}
                  onChangeText={setDepartment}
                  placeholder="e.g. Executive, Sales, Operations"
                />

                <Text style={styles.label}>WORK PHONE</Text>
                <GlassInput
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="+260 97 ..."
                  keyboardType="phone-pad"
                />

                <Text style={styles.label}>BIRTHDAY (YYYY-MM-DD)</Text>
                <GlassInput
                  value={birthday}
                  onChangeText={setBirthday}
                  placeholder="1995-06-15"
                />

                <GlassButton
                  onPress={handleSaveProfile}
                  disabled={savingProfile}
                  style={{ marginTop: 6 }}
                >
                  {savingProfile ? (
                    <ActivityIndicator color={GlassColors.accentDark} />
                  ) : (
                    <>
                      <Save size={15} color={GlassColors.accentDark} />
                      <Text style={styles.saveText}>Save Profile</Text>
                    </>
                  )}
                </GlassButton>
              </GlassCard>

              {/* Change Password Card */}
              <GlassCard style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.iconOrb}>
                    <Lock size={15} color={GlassColors.accent} />
                  </View>
                  <Text style={styles.cardTitle}>Change Password</Text>
                </View>

                <Text style={styles.label}>CURRENT PASSWORD</Text>
                <GlassInput
                  value={currentPassword}
                  onChangeText={setCurrentPassword}
                  placeholder="Enter current password"
                  secureTextEntry
                />

                <Text style={styles.label}>NEW PASSWORD (8+ CHARACTERS)</Text>
                <GlassInput
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder="Enter new password"
                  secureTextEntry
                />

                <GlassButton
                  variant="secondary"
                  onPress={handleChangePassword}
                  disabled={savingPassword}
                  style={{ marginTop: 4 }}
                >
                  {savingPassword ? (
                    <ActivityIndicator color={GlassColors.text} />
                  ) : (
                    <>
                      <Lock size={14} color={GlassColors.text} />
                      <Text style={styles.secondaryBtnText}>Update Password</Text>
                    </>
                  )}
                </GlassButton>
              </GlassCard>

              {/* Push Notifications Card */}
              <GlassCard style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.iconOrb}>
                    <Bell size={15} color={GlassColors.accent} />
                  </View>
                  <Text style={styles.cardTitle}>Push Notifications</Text>
                </View>

                <View style={styles.switchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.switchTitle}>Enable Push Alerts</Text>
                    <Text style={styles.switchSub}>
                      Get real-time alerts for approvals, POS sales, and paid invoices
                    </Text>
                  </View>
                  <Switch
                    value={pushEnabled}
                    onValueChange={handleTogglePush}
                    disabled={pushBusy || Platform.OS === "web"}
                    trackColor={{ false: "rgba(255,255,255,0.14)", true: GlassColors.accent }}
                    thumbColor={pushEnabled ? GlassColors.accentDark : "#E5E7EB"}
                  />
                </View>

                <Text style={styles.switchSub}>
                  Status:{" "}
                  {Platform.OS === "web"
                    ? "Available on iOS & Android builds"
                    : pushEnabled
                      ? pushToken
                        ? "Active · Device registered"
                        : "Permission granted (link EAS projectId for remote push)"
                      : pushPermission === "denied"
                        ? "Denied in OS settings"
                        : "Off"}
                </Text>

                {Platform.OS !== "web" ? (
                  <GlassButton
                    variant="secondary"
                    onPress={handleSendTestPush}
                    disabled={testingPush}
                    style={{ marginTop: 4 }}
                  >
                    {testingPush ? (
                      <ActivityIndicator color={GlassColors.text} />
                    ) : (
                      <>
                        <Bell size={14} color={GlassColors.text} />
                        <Text style={styles.secondaryBtnText}>Send Test Notification</Text>
                      </>
                    )}
                  </GlassButton>
                ) : null}
              </GlassCard>

              {/* Star Rating & Testimonials Card */}
              <GlassCard style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.iconOrb}>
                    <Star size={15} color={GlassColors.accent} fill={GlassColors.accent} />
                  </View>
                  <Text style={styles.cardTitle}>Rate DoneAsap</Text>
                </View>
                <Text style={styles.switchSub}>
                  {lastSubmittedRating
                    ? `You rated DoneAsap ${lastSubmittedRating}/5 stars. Tap a star to update your testimonial.`
                    : "Tap a star to leave a rating & testimonial synced with DoneAsap Web."}
                </Text>

                <View style={{ paddingVertical: 6 }}>
                  <StarRow
                    rating={lastSubmittedRating ?? 0}
                    onSelect={handleOpenRatingWithStars}
                    size={28}
                  />
                </View>

                <GlassButton
                  variant="secondary"
                  onPress={() => handleOpenRatingWithStars(lastSubmittedRating ?? 5)}
                >
                  <Star size={14} color={GlassColors.accent} />
                  <Text style={styles.secondaryBtnText}>
                    {lastSubmittedRating ? "Update Rating & Testimonial" : "Write a Testimonial"}
                  </Text>
                </GlassButton>
              </GlassCard>
            </>
          ) : section === "workspace" ? (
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
                  value={companyName}
                  onChangeText={setCompanyName}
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

                <GlassButton
                  onPress={handleSaveWorkspace}
                  disabled={savingWorkspace}
                  style={{ marginTop: 6 }}
                >
                  {savingWorkspace ? (
                    <ActivityIndicator color={GlassColors.accentDark} />
                  ) : (
                    <>
                      <Save size={15} color={GlassColors.accentDark} />
                      <Text style={styles.saveText}>Save Workspace Settings</Text>
                    </>
                  )}
                </GlassButton>
              </GlassCard>
            </>
          ) : (
            <>
              <GlassCard style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.iconOrb}>
                    <KeyRound size={15} color={GlassColors.accent} />
                  </View>
                  <Text style={styles.cardTitle}>Bring Your Own AI Key (BYOK)</Text>
                </View>
                <Text style={styles.switchSub}>
                  Add your own encrypted provider key for unlimited BYOK AI agent runs.
                </Text>

                <Text style={styles.label}>PROVIDER</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {AI_PROVIDERS.map((p) => {
                    const active = aiProvider === p.id;
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => setAiProvider(p.id)}
                        style={[styles.chip, active && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {p.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.label}>API KEY *</Text>
                <GlassInput
                  value={aiApiKey}
                  onChangeText={setAiApiKey}
                  placeholder="sk-..."
                  secureTextEntry
                  autoCapitalize="none"
                />

                <Text style={styles.label}>PREFERRED MODEL (OPTIONAL)</Text>
                <GlassInput
                  value={aiModel}
                  onChangeText={setAiModel}
                  placeholder="e.g. gpt-4o-mini or gemini-2.5-flash"
                  autoCapitalize="none"
                />

                <GlassButton onPress={handleAddAiKey} disabled={savingKey} style={{ marginTop: 4 }}>
                  {savingKey ? (
                    <ActivityIndicator color={GlassColors.accentDark} />
                  ) : (
                    <>
                      <KeyRound size={14} color={GlassColors.accentDark} />
                      <Text style={styles.saveText}>Save Encrypted Key</Text>
                    </>
                  )}
                </GlassButton>
              </GlassCard>

              {aiKeys.length > 0 ? (
                <GlassCard style={styles.card}>
                  <Text style={styles.cardTitle}>Saved Workspace Keys ({aiKeys.length})</Text>
                  {aiKeys.map((k) => (
                    <View key={k.id} style={styles.keyRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.switchTitle}>
                          {k.provider.toUpperCase()} {k.key_hint ? `(${k.key_hint})` : ""}
                        </Text>
                        <Text style={styles.switchSub} numberOfLines={1}>
                          {k.default_model || "Default model"} · {k.is_active ? "Active" : "Inactive"}
                        </Text>
                      </View>
                      <Pressable onPress={() => handleDeleteAiKey(k)} hitSlop={10}>
                        <Trash2 size={15} color={GlassColors.danger} />
                      </Pressable>
                    </View>
                  ))}
                </GlassCard>
              ) : null}
            </>
          )}

          {/* Always-Accessible Sign Out & Permanent Account Deletion */}
          <GlassButton variant="secondary" onPress={handleConfirmLogout}>
            <LogOut size={16} color={GlassColors.text} />
            <Text style={styles.secondaryBtnText}>Sign Out &amp; Clear Offline Data</Text>
          </GlassButton>

          <GlassCard variant="danger" style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.dangerOrb}>
                <AlertTriangle size={15} color={GlassColors.danger} />
              </View>
              <Text style={styles.dangerCardTitle}>Danger Zone</Text>
            </View>
            <Text style={styles.switchSub}>
              Permanently delete your DoneAsap account, cancel any linked web subscription, and
              erase local offline records. This cannot be undone.
            </Text>
            <GlassButton variant="danger" onPress={handleOpenDeleteAccount} style={{ marginTop: 4 }}>
              <Trash2 size={16} color={GlassColors.danger} />
              <Text style={styles.logoutText}>Delete Account Permanently</Text>
            </GlassButton>
          </GlassCard>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Permanent Account Deletion Confirmation Sheet */}
      <Modal
        visible={deleteModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!deletingAccount) setDeleteModalOpen(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleRow}>
                <AlertTriangle size={18} color={GlassColors.danger} />
                <Text style={styles.modalTitle} numberOfLines={1}>
                  Delete Account Permanently
                </Text>
              </View>
              <GlassPill
                onPress={() => {
                  if (!deletingAccount) setDeleteModalOpen(false);
                }}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            <Text style={styles.deleteWarnText}>
              This permanently removes your DoneAsap login ({user?.email}), cancels any linked web
              subscription, and clears offline data on this device. This action cannot be undone.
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
              onPress={() => {
                void handleConfirmDeleteAccount();
              }}
              disabled={deletingAccount}
              style={{ marginTop: 4 }}
            >
              {deletingAccount ? (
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

      <RatingModal
        visible={ratingModalVisible}
        initialRating={selectedStars}
        authorName={fullName || user?.name || ""}
        roleTitle={jobTitle}
        companyName={companyName || user?.organizationName || ""}
        isOnline={isOnline}
        onClose={() => setRatingModalVisible(false)}
        onSubmitted={(stars) => setLastSubmittedRating(stars)}
      />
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
  segmentRow: { flexDirection: "row", padding: 4, gap: 6 },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 999,
  },
  segmentBtnActive: { backgroundColor: GlassColors.accent },
  segmentText: { color: GlassColors.textSecondary, fontSize: 12.5, fontWeight: "700" },
  segmentTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  quickPill: { paddingHorizontal: 12, paddingVertical: 8 },
  quickPillText: { color: GlassColors.accent, fontSize: 12, fontWeight: "700" },
  offlineCard: { padding: 22, alignItems: "center", gap: 8 },
  offlineTitle: { color: GlassColors.warning, fontSize: 15, fontWeight: "800" },
  offlineText: { color: GlassColors.textSecondary, fontSize: 12.5, textAlign: "center", lineHeight: 18 },
  identityCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 15,
  },
  avatarOrb: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: "rgba(250, 204, 21, 0.18)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.4)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: GlassColors.accent, fontSize: 15, fontWeight: "800" },
  identityName: { color: GlassColors.text, fontSize: 15.5, fontWeight: "800" },
  identityMeta: { color: GlassColors.textMuted, fontSize: 11.5, marginTop: 2 },
  roleBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(52, 211, 153, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(52, 211, 153, 0.35)",
  },
  roleText: { color: GlassColors.success, fontSize: 10, fontWeight: "800" },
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
  secondaryBtnText: { color: GlassColors.text, fontSize: 14, fontWeight: "700" },
  logoutText: { color: GlassColors.danger, fontSize: 14, fontWeight: "700" },
  keyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.08)",
  },
  dangerOrb: {
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: "rgba(239, 68, 68, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(252, 165, 165, 0.36)",
    alignItems: "center",
    justifyContent: "center",
  },
  dangerCardTitle: { color: GlassColors.danger, fontSize: 16, fontWeight: "800" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(3, 5, 12, 0.72)",
    justifyContent: "flex-end",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  modalTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  modalTitle: { color: GlassColors.text, fontSize: 17, fontWeight: "800", flex: 1 },
  deleteWarnText: {
    color: GlassColors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
});
