import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { Mail, Send, X, WifiOff, CheckCircle2, Plug } from "lucide-react-native";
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

interface EmailDispatchItem {
  id: string;
  recipient: string;
  cc?: string | null;
  subject: string;
  body?: string | null;
  status: string;
  provider?: string | null;
  createdAt?: string | null;
}

export default function EmailDispatchScreen() {
  const router = useRouter();
  const { isOnline } = useAuth();
  const [dispatches, setDispatches] = useState<EmailDispatchItem[]>([]);
  const [gmailConnected, setGmailConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const loadDispatches = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{
        dispatches?: EmailDispatchItem[];
        gmailConnected?: boolean;
      }>("/api/email/dispatch");
      if (res.ok && res.data) {
        setDispatches(Array.isArray(res.data.dispatches) ? res.data.dispatches : []);
        setGmailConnected(Boolean(res.data.gmailConnected));
      }
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    loadDispatches();
  }, [loadDispatches]);

  const handleSend = async () => {
    if (!isOnline) {
      Alert.alert("Offline", "Reconnect to the internet to dispatch emails.");
      return;
    }
    if (!to.trim() || !subject.trim() || !body.trim()) {
      Alert.alert("Missing Fields", "Enter recipient email, subject, and message.");
      return;
    }
    setSending(true);
    try {
      const res = await apiFetch<{
        success?: boolean;
        provider?: string;
        deliveryChannel?: string;
      }>("/api/email/send", {
        method: "POST",
        body: JSON.stringify({
          to: to.trim(),
          cc: cc.trim() || undefined,
          subject: subject.trim(),
          text: body.trim(),
          documentType: "direct",
        }),
      });
      if (!res.ok) {
        Alert.alert("Send Failed", res.error || "Could not send email.");
        return;
      }
      setTo("");
      setCc("");
      setSubject("");
      setBody("");
      await loadDispatches();
      Alert.alert(
        "Email Dispatched",
        `Delivered via ${res.data?.provider || (gmailConnected ? "Connected Gmail" : "DoneAsap Mail")}.`
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <LiquidScreen edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <View style={styles.header}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={1}>
              Email Dispatch
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              Send client emails via Connected Gmail or DoneAsap Mail
            </Text>
          </View>
          <GlassPill onPress={() => router.back()} style={styles.closePill}>
            <X size={16} color={GlassColors.text} />
          </GlassPill>
        </View>

        {!isOnline ? (
          <GlassCard variant="warning" style={styles.offlineBox}>
            <WifiOff size={22} color={GlassColors.warning} />
            <Text style={styles.offlineTitle}>Internet Required</Text>
            <Text style={styles.offlineText}>
              Reconnect to compose client emails and inspect your dispatch log.
            </Text>
          </GlassCard>
        ) : (
          <FlatList
            data={dispatches}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <RefreshControl
                refreshing={loading}
                onRefresh={loadDispatches}
                tintColor={GlassColors.accent}
              />
            }
            ListHeaderComponent={
              <View style={{ gap: 12, marginBottom: 16 }}>
                {/* Delivery Channel Banner */}
                <GlassCard
                  variant={gmailConnected ? "success" : "clear"}
                  radius={18}
                  style={styles.channelCard}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={styles.channelRow}>
                      <CheckCircle2
                        size={14}
                        color={gmailConnected ? GlassColors.success : GlassColors.accent}
                      />
                      <Text style={styles.channelTitle}>
                        {gmailConnected ? "Connected Gmail (Primary Inbox)" : "DoneAsap Mail"}
                      </Text>
                    </View>
                    <Text style={styles.channelSub}>
                      {gmailConnected
                        ? "Emails send directly from your linked Gmail OAuth account."
                        : "Connect Gmail in Composio Integrations for direct personal inbox delivery."}
                    </Text>
                  </View>
                  {!gmailConnected ? (
                    <Pressable
                      onPress={() => router.push("/integrations")}
                      style={styles.connectMiniBtn}
                    >
                      <Plug size={12} color={GlassColors.accentDark} />
                      <Text style={styles.connectMiniText}>Gmail</Text>
                    </Pressable>
                  ) : null}
                </GlassCard>

                {/* Compose Form */}
                <GlassCard variant="accent" radius={22} style={styles.composeCard}>
                  <View style={styles.composeHeader}>
                    <View style={styles.iconOrb}>
                      <Mail size={14} color={GlassColors.accent} />
                    </View>
                    <Text style={styles.composeTitle}>Compose Email</Text>
                  </View>

                  <GlassInput
                    value={to}
                    onChangeText={setTo}
                    placeholder="To (client@company.com) *"
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                  <GlassInput
                    value={cc}
                    onChangeText={setCc}
                    placeholder="CC (optional)"
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                  <GlassInput
                    value={subject}
                    onChangeText={setSubject}
                    placeholder="Subject *"
                  />
                  <GlassInput
                    value={body}
                    onChangeText={setBody}
                    placeholder="Write your message..."
                    multiline
                    style={{ minHeight: 92, textAlignVertical: "top" }}
                  />

                  <GlassButton onPress={handleSend} disabled={sending}>
                    {sending ? (
                      <ActivityIndicator color={GlassColors.accentDark} />
                    ) : (
                      <>
                        <Send size={14} color={GlassColors.accentDark} />
                        <Text style={styles.sendBtnText}>Send Email</Text>
                      </>
                    )}
                  </GlassButton>
                </GlassCard>

                <Text style={styles.sectionLabel}>RECENT DISPATCHES ({dispatches.length})</Text>
              </View>
            }
            ListEmptyComponent={
              loading ? (
                <ActivityIndicator color={GlassColors.accent} style={{ marginTop: 28 }} />
              ) : (
                <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
                  <Text style={styles.emptyText}>
                    No emails dispatched yet. Send your first client email above.
                  </Text>
                </GlassCard>
              )
            }
            renderItem={({ item }) => (
              <GlassCard radius={20} style={styles.dispatchCard}>
                <View style={styles.dispatchTop}>
                  <Text style={styles.recipient} numberOfLines={1}>
                    {item.recipient}
                  </Text>
                  <Text style={styles.statusBadge}>{(item.status || "SENT").toUpperCase()}</Text>
                </View>
                <Text style={styles.dispatchSubject} numberOfLines={1}>
                  {item.subject}
                </Text>
                <Text style={styles.dispatchMeta} numberOfLines={1}>
                  {item.provider || "DoneAsap Mail"}
                  {item.createdAt
                    ? ` · ${new Date(item.createdAt).toLocaleDateString()}`
                    : ""}
                </Text>
              </GlassCard>
            )}
          />
        )}
      </KeyboardAvoidingView>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
  },
  title: { color: GlassColors.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 12, marginTop: 2 },
  closePill: { width: 36, height: 36, paddingHorizontal: 0, paddingVertical: 0 },
  list: { paddingHorizontal: 16, paddingBottom: 36 },
  offlineBox: { marginHorizontal: 16, padding: 22, alignItems: "center", gap: 8 },
  offlineTitle: { color: GlassColors.warning, fontSize: 15, fontWeight: "800" },
  offlineText: { color: GlassColors.textSecondary, fontSize: 12.5, textAlign: "center", lineHeight: 18 },
  channelCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
  },
  channelRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  channelTitle: { color: GlassColors.text, fontSize: 13.5, fontWeight: "800" },
  channelSub: { color: GlassColors.textSecondary, fontSize: 11.5, marginTop: 3, lineHeight: 16 },
  connectMiniBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: GlassColors.accent,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  connectMiniText: { color: GlassColors.accentDark, fontSize: 11.5, fontWeight: "800" },
  composeCard: { padding: 15, gap: 10 },
  composeHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  iconOrb: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: "rgba(250, 204, 21, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.34)",
    alignItems: "center",
    justifyContent: "center",
  },
  composeTitle: { color: GlassColors.text, fontSize: 15, fontWeight: "800" },
  sendBtnText: { color: GlassColors.accentDark, fontSize: 14.5, fontWeight: "800" },
  sectionLabel: {
    color: GlassColors.textMuted,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.9,
    paddingHorizontal: 4,
  },
  emptyBox: { padding: 20 },
  emptyText: { color: GlassColors.textSecondary, fontSize: 13 },
  dispatchCard: { padding: 14, marginBottom: 9, gap: 4 },
  dispatchTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  recipient: { color: GlassColors.text, fontSize: 14, fontWeight: "700", flex: 1 },
  statusBadge: { color: GlassColors.success, fontSize: 10.5, fontWeight: "800", letterSpacing: 0.5 },
  dispatchSubject: { color: GlassColors.textSecondary, fontSize: 13, fontWeight: "600" },
  dispatchMeta: { color: GlassColors.textMuted, fontSize: 11 },
});
