import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Bot, CheckCircle2, Eye, WifiOff, X, Save, Trash2 } from "lucide-react-native";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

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
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Text style={styles.title}>AI Approval Queue</Text>
        <Text style={styles.subtitle}>
          Review, edit &amp; approve AI-drafted contracts, emails &amp; quotes
        </Text>
      </View>

      {!isOnline ? (
        <View style={styles.offlineBox}>
          <WifiOff size={28} color="#FBBF24" />
          <Text style={styles.offlineTitle}>Internet Required for AI Queue</Text>
          <Text style={styles.offlineText}>
            AI agent proposals sync live from doneasap.app. Reconnect to review or approve pending
            drafts. Your POS, Clients, and Finance tabs continue working offline.
          </Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={loadApprovals} tintColor="#FACC15" />
          }
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color="#FACC15" style={{ marginTop: 40 }} />
            ) : (
              <View style={styles.emptyBox}>
                <Bot size={26} color="#94A3B8" />
                <Text style={styles.emptyTitle}>All caught up</Text>
                <Text style={styles.emptyText}>
                  No AI proposals waiting for approval right now. Pull down to refresh.
                </Text>
              </View>
            )
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => openItem(item)} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.agentBadge}>{item.agentName || "AI Agent"}</Text>
                <Text style={styles.timeText}>{item.timestamp || "Pending"}</Text>
              </View>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.cardDesc} numberOfLines={2}>
                {item.description}
              </Text>
              <View style={styles.reviewPill}>
                <Eye size={13} color="#FACC15" />
                <Text style={styles.reviewPillText}>Tap to Review &amp; Edit Draft</Text>
              </View>
            </Pressable>
          )}
        />
      )}

      <Modal visible={Boolean(selected)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Review &amp; Edit AI Draft</Text>
              <Pressable onPress={() => setSelected(null)}>
                <X size={20} color="#94A3B8" />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 10 }}>
              <Text style={styles.label}>PROPOSAL TITLE</Text>
              <TextInput
                value={editTitle}
                onChangeText={setEditTitle}
                style={styles.input}
              />
              <Text style={styles.label}>PREPARED DOCUMENT / MESSAGE</Text>
              <TextInput
                value={editBody}
                onChangeText={setEditBody}
                multiline
                style={[styles.input, { minHeight: 220, textAlignVertical: "top" }]}
              />
            </ScrollView>

            <View style={styles.actionRow}>
              <Pressable
                onPress={() => handleAction("pending_approval")}
                disabled={busy}
                style={styles.secondaryBtn}
              >
                <Save size={14} color="#F8FAFC" />
                <Text style={styles.secondaryText}>Save Edits</Text>
              </Pressable>
              <Pressable
                onPress={() => handleAction("dismissed")}
                disabled={busy}
                style={styles.dangerBtn}
              >
                <Trash2 size={14} color="#FCA5A5" />
                <Text style={styles.dangerText}>Dismiss</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => handleAction("approved")}
              disabled={busy}
              style={styles.approveBtn}
            >
              {busy ? (
                <ActivityIndicator color="#040508" />
              ) : (
                <>
                  <CheckCircle2 size={16} color="#040508" />
                  <Text style={styles.approveText}>Approve &amp; Execute</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#040508" },
  header: { padding: 16, paddingBottom: 10 },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#94A3B8", fontSize: 12, marginTop: 2 },
  list: { paddingHorizontal: 16, paddingBottom: 40 },
  offlineBox: {
    margin: 16,
    padding: 24,
    borderRadius: 20,
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "rgba(251,191,36,0.35)",
    alignItems: "center",
    gap: 10,
  },
  offlineTitle: { color: "#FBBF24", fontSize: 16, fontWeight: "800" },
  offlineText: { color: "#94A3B8", fontSize: 13, textAlign: "center", lineHeight: 19 },
  emptyBox: {
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 18,
    padding: 28,
    alignItems: "center",
    gap: 8,
    marginTop: 16,
  },
  emptyTitle: { color: "#F8FAFC", fontSize: 16, fontWeight: "800" },
  emptyText: { color: "#94A3B8", fontSize: 13, textAlign: "center" },
  card: {
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 16,
    padding: 15,
    marginBottom: 10,
    gap: 6,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  agentBadge: {
    color: "#FACC15",
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  timeText: { color: "#64748B", fontSize: 11 },
  cardTitle: { color: "#F8FAFC", fontSize: 15, fontWeight: "700" },
  cardDesc: { color: "#94A3B8", fontSize: 12, lineHeight: 18 },
  reviewPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  reviewPillText: { color: "#FACC15", fontSize: 12, fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.78)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#0C101A",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 12,
    borderTopWidth: 1,
    borderColor: "#1E293B",
  },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  modalTitle: { color: "#F8FAFC", fontSize: 17, fontWeight: "800" },
  label: { color: "#94A3B8", fontSize: 10, fontWeight: "700", letterSpacing: 0.8 },
  input: {
    backgroundColor: "#06080F",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: "#F8FAFC",
    fontSize: 14,
  },
  actionRow: { flexDirection: "row", gap: 10 },
  secondaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#1E293B",
    borderRadius: 12,
    paddingVertical: 12,
  },
  secondaryText: { color: "#F8FAFC", fontSize: 13, fontWeight: "700" },
  dangerBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(239,68,68,0.12)",
    borderWidth: 1,
    borderColor: "rgba(239,68,68,0.35)",
    borderRadius: 12,
    paddingVertical: 12,
  },
  dangerText: { color: "#FCA5A5", fontSize: 13, fontWeight: "700" },
  approveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FACC15",
    borderRadius: 14,
    paddingVertical: 14,
  },
  approveText: { color: "#040508", fontSize: 15, fontWeight: "800" },
});
