import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Sparkles, CheckCircle2, Eye, WifiOff, X, Save, Trash2 } from "lucide-react-native";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassGroup,
  GlassInput,
  GlassPill,
  GlassSheet,
  LiquidScreen,
  useLiquidTabBottomPadding,
} from "@/components/liquid-glass";

interface ApprovalItem {
  id: string;
  agentName: string;
  title: string;
  description: string;
  toolName?: string | null;
  toolArgs?: Record<string, any> | null;
  status: string;
  timestamp: string;
}

export default function ApprovalsScreen() {
  const bottomPad = useLiquidTabBottomPadding();
  const { isOnline } = useAuth();
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ApprovalItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [busy, setBusy] = useState(false);

  const loadApprovals = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ actions?: ApprovalItem[] }>("/api/agents/approvals");
      if (res.ok && Array.isArray(res.data?.actions)) {
        setItems(res.data.actions.filter((a) => a.status === "pending_approval"));
      }
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  const openItem = (item: ApprovalItem) => {
    setSelected(item);
    setEditTitle(item.title || "");
    const args = item.toolArgs || {};
    const bodyText =
      args.content || args.body || args.notes || args.message || item.description || "";
    setEditBody(String(bodyText));
  };

  const buildUpdatedToolArgs = (item: ApprovalItem) => {
    const args = { ...(item.toolArgs || {}) };
    if (item.toolName === "draft_contract") args.content = editBody;
    else if (item.toolName === "send_client_email") args.body = editBody;
    else if (item.toolName === "draft_invoice" || item.toolName === "draft_quote")
      args.notes = editBody;
    else if (item.toolName === "post_team_channel_update") args.message = editBody;
    else args.content = editBody;
    return args;
  };

  const handleAction = async (status: "pending_approval" | "approved" | "dismissed") => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/agents/approvals/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          title: editTitle.trim() || selected.title,
          toolArgs: buildUpdatedToolArgs(selected),
        }),
      });
      if (!res.ok) {
        Alert.alert("Error", res.error || "Could not update proposal.");
        return;
      }
      setSelected(null);
      await loadApprovals();
      Alert.alert(
        status === "approved"
          ? "Approved & Executed"
          : status === "dismissed"
          ? "Proposal Dismissed"
          : "Draft Saved",
        status === "approved"
          ? "Your edits were saved and the AI action has been executed."
          : status === "dismissed"
          ? "Removed from the approval queue."
          : "Edits saved to the approval queue."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <LiquidScreen edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>AI Approval Queue</Text>
        <Text style={styles.subtitle}>
          Review, edit &amp; approve AI-drafted contracts, emails &amp; quotes
        </Text>
      </View>

      {!isOnline ? (
        <GlassCard variant="warning" style={styles.offlineBox}>
          <View style={styles.iconOrb}>
            <WifiOff size={24} color={GlassColors.warning} />
          </View>
          <Text style={styles.offlineTitle}>Internet Required for AI Queue</Text>
          <Text style={styles.offlineText}>
            AI agent proposals sync live from doneasap.app. Reconnect to review or approve pending
            drafts. Your POS, Clients, and Finance tabs continue working offline.
          </Text>
        </GlassCard>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={loadApprovals} tintColor={GlassColors.accent} />
          }
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={GlassColors.accent} style={{ marginTop: 40 }} />
            ) : (
              <GlassCard variant="clear" style={styles.emptyBox}>
                <View style={styles.emptyOrb}>
                  <Sparkles size={22} color={GlassColors.accent} />
                </View>
                <Text style={styles.emptyTitle}>All caught up</Text>
                <Text style={styles.emptyText}>
                  No AI proposals waiting for approval right now. Pull down to refresh.
                </Text>
              </GlassCard>
            )
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => openItem(item)}
              style={({ pressed }) => [pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
            >
              <GlassCard radius={22} interactive style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.agentBadge} numberOfLines={1}>
                    {item.agentName || "AI Agent"}
                  </Text>
                  <Text style={styles.timeText} numberOfLines={1}>
                    {item.timestamp || "Pending"}
                  </Text>
                </View>
                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.cardDesc} numberOfLines={2}>
                  {item.description}
                </Text>
                <View style={styles.reviewPill}>
                  <Eye size={13} color={GlassColors.accent} />
                  <Text style={styles.reviewPillText}>Tap to Review &amp; Edit Draft</Text>
                </View>
              </GlassCard>
            </Pressable>
          )}
        />
      )}

      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                Review &amp; Edit AI Draft
              </Text>
              <GlassPill onPress={() => setSelected(null)} style={styles.closePill}>
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>
            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={{ gap: 10 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.label}>PROPOSAL TITLE</Text>
              <GlassInput value={editTitle} onChangeText={setEditTitle} />
              <Text style={styles.label}>PREPARED DOCUMENT / MESSAGE</Text>
              <GlassInput
                value={editBody}
                onChangeText={setEditBody}
                multiline
                style={{ minHeight: 160, textAlignVertical: "top" }}
              />
            </ScrollView>

            <GlassGroup spacing={10} style={styles.actionRow}>
              <View style={{ flex: 1 }}>
                <GlassButton
                  variant="secondary"
                  onPress={() => handleAction("pending_approval")}
                  disabled={busy}
                  style={{ paddingVertical: 12 }}
                >
                  <Save size={14} color={GlassColors.text} />
                  <Text style={styles.secondaryText}>Save Edits</Text>
                </GlassButton>
              </View>
              <View style={{ flex: 1 }}>
                <GlassButton
                  variant="danger"
                  onPress={() => handleAction("dismissed")}
                  disabled={busy}
                  style={{ paddingVertical: 12 }}
                >
                  <Trash2 size={14} color={GlassColors.danger} />
                  <Text style={styles.dangerText}>Dismiss</Text>
                </GlassButton>
              </View>
            </GlassGroup>

            <GlassButton onPress={() => handleAction("approved")} disabled={busy}>
              {busy ? (
                <ActivityIndicator color={GlassColors.accentDark} />
              ) : (
                <>
                  <CheckCircle2 size={16} color={GlassColors.accentDark} />
                  <Text style={styles.approveText}>Approve &amp; Execute</Text>
                </>
              )}
            </GlassButton>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 },
  title: { color: GlassColors.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 12, marginTop: 2 },
  list: { paddingHorizontal: 16 },
  offlineBox: {
    marginHorizontal: 16,
    padding: 24,
    alignItems: "center",
    gap: 10,
  },
  iconOrb: {
    width: 48,
    height: 48,
    borderRadius: 999,
    backgroundColor: "rgba(251, 191, 36, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.36)",
    alignItems: "center",
    justifyContent: "center",
  },
  offlineTitle: { color: GlassColors.warning, fontSize: 16, fontWeight: "800" },
  offlineText: { color: GlassColors.textSecondary, fontSize: 13, textAlign: "center", lineHeight: 19 },
  emptyBox: {
    padding: 28,
    alignItems: "center",
    gap: 10,
    marginTop: 12,
  },
  emptyOrb: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: "rgba(250, 204, 21, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: { color: GlassColors.text, fontSize: 16, fontWeight: "800" },
  emptyText: { color: GlassColors.textSecondary, fontSize: 13, textAlign: "center", lineHeight: 19 },
  card: {
    padding: 16,
    marginBottom: 10,
    gap: 6,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  agentBadge: {
    color: GlassColors.accent,
    fontSize: 10.5,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.7,
    flexShrink: 1,
  },
  timeText: { color: GlassColors.textMuted, fontSize: 11, flexShrink: 0 },
  cardTitle: { color: GlassColors.text, fontSize: 15.5, fontWeight: "700" },
  cardDesc: { color: GlassColors.textSecondary, fontSize: 12.5, lineHeight: 18 },
  reviewPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  reviewPillText: { color: GlassColors.accent, fontSize: 12, fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(3, 5, 12, 0.72)",
    justifyContent: "flex-end",
  },
  modalScroll: { flexShrink: 1 },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  modalTitle: { color: GlassColors.text, fontSize: 18, fontWeight: "800", flex: 1 },
  closePill: { width: 32, height: 32, paddingHorizontal: 0, paddingVertical: 0 },
  label: { color: GlassColors.textMuted, fontSize: 10.5, fontWeight: "700", letterSpacing: 0.9 },
  actionRow: { flexDirection: "row", gap: 10 },
  secondaryText: { color: GlassColors.text, fontSize: 13, fontWeight: "700" },
  dangerText: { color: GlassColors.danger, fontSize: 13, fontWeight: "700" },
  approveText: { color: GlassColors.accentDark, fontSize: 15, fontWeight: "800" },
});
