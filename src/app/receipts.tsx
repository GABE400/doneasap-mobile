import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import {
  Download,
  Eye,
  Save,
  Share2,
  Trash2,
  X,
} from "lucide-react-native";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { deleteLocalRecord, listLocalReceipts, type LocalReceipt } from "@/lib/db";
import {
  downloadLocalReceiptPdf,
  downloadRemotePdf,
  viewRemoteDocument,
} from "@/lib/documents";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassGroup,
  GlassInput,
  GlassPill,
  GlassSheet,
  LiquidScreen,
} from "@/components/liquid-glass";

export default function ReceiptsScreen() {
  const router = useRouter();
  const { user, isOnline, syncVersion, triggerSync, refreshLocalCounters } = useAuth();
  const [receipts, setReceipts] = useState<LocalReceipt[]>([]);
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(30);
  const [selected, setSelected] = useState<LocalReceipt | null>(null);
  const [editClient, setEditClient] = useState("");
  const [editRail, setEditRail] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    listLocalReceipts(2000).then(setReceipts).catch(() => {});
  }, [syncVersion]);

  const filtered = receipts.filter(
    (r) =>
      r.client_name.toLowerCase().includes(search.toLowerCase()) ||
      r.receipt_number.toLowerCase().includes(search.toLowerCase()) ||
      (r.rail || "").toLowerCase().includes(search.toLowerCase())
  );
  const visibleReceipts = filtered.slice(0, visibleCount);
  const remainingReceipts = Math.max(0, filtered.length - visibleReceipts.length);

  const openReceipt = (r: LocalReceipt) => {
    setSelected(r);
    setEditClient(r.client_name || "");
    setEditRail(r.rail || "POS");
    setEditAmount(String(r.amount ?? ""));
  };

  const parseReceiptItems = (
    raw?: string | null
  ): Array<{ description?: string; quantity?: number; unitPrice?: number }> => {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const parseCashFromNotes = (
    notes?: string | null,
    amount = 0
  ): { cashTendered: number | null; changeGiven: number | null } => {
    if (!notes) return { cashTendered: null, changeGiven: null };
    const cashMatch = notes.match(/Cash Paid:\s*[A-Z]{2,5}\s*([\d,]+(?:\.\d+)?)/i);
    const changeMatch = notes.match(/Change:\s*[A-Z]{2,5}\s*([\d,]+(?:\.\d+)?)/i);
    const parsedCash = cashMatch ? Number(cashMatch[1].replace(/,/g, "")) : null;
    const parsedChange = changeMatch ? Number(changeMatch[1].replace(/,/g, "")) : null;
    if (parsedCash === null || !Number.isFinite(parsedCash)) {
      return { cashTendered: null, changeGiven: null };
    }
    return {
      cashTendered: parsedCash,
      changeGiven:
        parsedChange !== null && Number.isFinite(parsedChange)
          ? parsedChange
          : Math.max(0, Number((parsedCash - amount).toFixed(2))),
    };
  };

  const handleDownload = async (r: LocalReceipt) => {
    setDownloading(true);
    try {
      if (r.id.startsWith("local_") || !isOnline) {
        const cashInfo = parseCashFromNotes(r.notes, Number(r.amount || 0));
        await downloadLocalReceiptPdf({
          receiptNumber: r.receipt_number,
          clientName: r.client_name,
          amount: Number(r.amount || 0),
          currency: r.currency,
          rail: r.rail,
          createdAt: r.created_at,
          orgName: user?.organizationName,
          cashTendered: cashInfo.cashTendered,
          changeGiven: cashInfo.changeGiven,
          items: parseReceiptItems(r.items_json),
        });
      } else {
        await downloadRemotePdf("receipts", r.id, `${r.receipt_number}.pdf`);
      }
    } finally {
      setDownloading(false);
    }
  };

  const handleShareText = async (r: LocalReceipt) => {
    await Share.share({
      title: `Receipt ${r.receipt_number}`,
      message: `Receipt ${r.receipt_number}\nClient: ${r.client_name}\nAmount: ${r.currency} ${Number(
        r.amount || 0
      ).toLocaleString()}\nMethod: ${r.rail || "POS"}\nIssued via DoneAsap`,
    }).catch(() => {});
  };

  const handleSaveEdit = async () => {
    if (!selected) return;
    if (!isOnline || selected.id.startsWith("local_")) {
      Alert.alert("Sync Required", "Connect online and sync first to edit this receipt.");
      return;
    }
    const numAmt = Number(editAmount.replace(/[^0-9.]/g, ""));
    if (!editClient.trim() || !Number.isFinite(numAmt) || numAmt <= 0) {
      Alert.alert("Invalid Input", "Enter a client name and valid amount > 0.");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch(`/api/receipts/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          clientName: editClient.trim(),
          rail: editRail.trim() || "POS",
          amount: numAmt,
        }),
      });
      if (!res.ok) {
        Alert.alert("Update Failed", res.error || "Could not update receipt.");
        return;
      }
      setSelected(null);
      await triggerSync().catch(() => {});
      Alert.alert("Receipt Updated", "Changes saved and synced.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = () => {
    if (!selected) return;
    Alert.alert(
      `Delete ${selected.receipt_number}?`,
      "This permanently removes this receipt from your records.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            if (!selected.id.startsWith("local_")) {
              if (!isOnline) {
                Alert.alert("Offline", "Reconnect to delete synced receipts.");
                return;
              }
              setBusy(true);
              const res = await apiFetch(`/api/receipts/${selected.id}`, {
                method: "DELETE",
              });
              setBusy(false);
              if (!res.ok) {
                Alert.alert("Delete Failed", res.error || "Could not delete receipt.");
                return;
              }
            }
            await deleteLocalRecord("receipts", selected.id);
            setSelected(null);
            await refreshLocalCounters();
          },
        },
      ]
    );
  };

  return (
    <LiquidScreen edges={["top", "bottom"]}>
      <View style={styles.header}>
        <View style={styles.topRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={1}>
              Sales &amp; Receipts
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {receipts.length} receipt{receipts.length === 1 ? "" : "s"} · Offline-ready history
            </Text>
          </View>
          <GlassPill onPress={() => router.back()} style={styles.closePill}>
            <X size={16} color={GlassColors.text} />
          </GlassPill>
        </View>
        <GlassInput
          value={search}
          onChangeText={(val) => {
            setSearch(val);
            setVisibleCount(30);
          }}
          placeholder="Search receipt #, client, or payment rail..."
          style={styles.search}
        />
      </View>

      <FlatList
        data={visibleReceipts}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={
          remainingReceipts > 0 ? (
            <GlassButton
              variant="secondary"
              onPress={() => setVisibleCount((c) => c + 30)}
              style={{ marginTop: 4, paddingVertical: 10 }}
            >
              <Text style={styles.secondaryBtnText}>
                Load More ({visibleReceipts.length} of {filtered.length} shown)
              </Text>
            </GlassButton>
          ) : undefined
        }
        ListEmptyComponent={
          <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
            <Text style={styles.emptyText}>No matching receipts found.</Text>
          </GlassCard>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => openReceipt(item)}
            style={({ pressed }) => [pressed && { opacity: 0.85 }]}
          >
            <GlassCard radius={20} interactive style={styles.card}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.client_name}
                </Text>
                <Text style={styles.cardSub} numberOfLines={1}>
                  {item.receipt_number} · {item.rail || "POS"} ·{" "}
                  {item.created_at ? new Date(item.created_at).toLocaleDateString() : "Recent"}
                </Text>
              </View>
              <Text style={styles.amount}>
                {item.currency} {Number(item.amount || 0).toLocaleString()}
              </Text>
            </GlassCard>
          </Pressable>
        )}
      />

      {/* Receipt View / PDF / Edit / Delete Modal */}
      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!busy) setSelected(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {selected?.receipt_number || "Receipt"}
              </Text>
              <GlassPill
                onPress={() => !busy && setSelected(null)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            {selected ? (
              <ScrollView
                style={{ maxHeight: 500 }}
                contentContainerStyle={{ gap: 10, paddingBottom: 8 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {/* Itemized Breakdown Preview */}
                <GlassCard variant="clear" radius={16} style={styles.summaryBox}>
                  <View style={styles.summaryTop}>
                    <Text style={styles.cardTitle}>{selected.client_name}</Text>
                    <Text style={styles.amount}>
                      {selected.currency} {Number(selected.amount || 0).toLocaleString()}
                    </Text>
                  </View>
                  <Text style={styles.cardSub}>
                    {selected.rail || "POS"} ·{" "}
                    {selected.created_at ? new Date(selected.created_at).toLocaleString() : "Recent"}
                  </Text>
                  {parseReceiptItems(selected.items_json).length > 0 ? (
                    <View style={styles.itemsWrap}>
                      {parseReceiptItems(selected.items_json).map((it, idx) => (
                        <View key={idx} style={styles.itemRow}>
                          <Text style={styles.itemText} numberOfLines={1}>
                            {it.quantity || 1}× {it.description || "Item"}
                          </Text>
                          <Text style={styles.itemAmt}>
                            {selected.currency}{" "}
                            {(Number(it.quantity || 1) * Number(it.unitPrice || 0)).toLocaleString()}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </GlassCard>

                <GlassGroup spacing={8} style={styles.actionRow}>
                  <View style={{ flex: 1 }}>
                    <GlassButton
                      variant="secondary"
                      onPress={() => viewRemoteDocument("receipts", selected.id)}
                      style={{ paddingVertical: 11 }}
                    >
                      <Eye size={14} color={GlassColors.accent} />
                      <Text style={styles.shareBtnText}>View Doc</Text>
                    </GlassButton>
                  </View>
                  <View style={{ flex: 1 }}>
                    <GlassButton
                      variant="secondary"
                      disabled={downloading}
                      onPress={() => handleDownload(selected)}
                      style={{ paddingVertical: 11 }}
                    >
                      {downloading ? (
                        <ActivityIndicator size="small" color={GlassColors.accent} />
                      ) : (
                        <>
                          <Download size={14} color={GlassColors.accent} />
                          <Text style={styles.shareBtnText}>Download PDF</Text>
                        </>
                      )}
                    </GlassButton>
                  </View>
                </GlassGroup>

                <GlassButton
                  variant="secondary"
                  onPress={() => handleShareText(selected)}
                >
                  <Share2 size={14} color={GlassColors.text} />
                  <Text style={styles.secondaryBtnText}>Share Receipt Summary</Text>
                </GlassButton>

                <Text style={styles.sectionLabel}>EDIT RECEIPT</Text>
                <GlassInput
                  value={editClient}
                  onChangeText={setEditClient}
                  placeholder="Customer Name"
                />
                <GlassInput
                  value={editRail}
                  onChangeText={setEditRail}
                  placeholder="Payment Method (Cash, Mobile Money, Card)"
                />
                <GlassInput
                  value={editAmount}
                  onChangeText={setEditAmount}
                  placeholder={`Amount (${selected.currency})`}
                  keyboardType="decimal-pad"
                />
                <GlassButton
                  variant="secondary"
                  onPress={handleSaveEdit}
                  disabled={busy}
                >
                  {busy ? (
                    <ActivityIndicator color={GlassColors.text} />
                  ) : (
                    <>
                      <Save size={14} color={GlassColors.text} />
                      <Text style={styles.secondaryBtnText}>Save Edits</Text>
                    </>
                  )}
                </GlassButton>

                <GlassButton
                  variant="danger"
                  onPress={handleDelete}
                  disabled={busy}
                >
                  <Trash2 size={14} color={GlassColors.danger} />
                  <Text style={styles.dangerBtnText}>Delete Receipt</Text>
                </GlassButton>
              </ScrollView>
            ) : null}
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10, gap: 12 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  title: { color: GlassColors.text, fontSize: 23, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 12, marginTop: 2 },
  closePill: { width: 36, height: 36, paddingHorizontal: 0, paddingVertical: 0 },
  search: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 11 },
  list: { paddingHorizontal: 16, paddingBottom: 36 },
  emptyBox: { padding: 20, marginTop: 8 },
  emptyText: { color: GlassColors.textSecondary, fontSize: 13 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 15,
    marginBottom: 9,
  },
  cardTitle: { color: GlassColors.text, fontSize: 14.5, fontWeight: "700" },
  cardSub: { color: GlassColors.textSecondary, fontSize: 11.5, marginTop: 3 },
  amount: { color: GlassColors.accent, fontSize: 14.5, fontWeight: "800", flexShrink: 0 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(3, 5, 12, 0.72)",
    justifyContent: "flex-end",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  modalTitle: { color: GlassColors.text, fontSize: 17, fontWeight: "800", flex: 1 },
  actionRow: { flexDirection: "row", gap: 8 },
  sectionLabel: {
    color: GlassColors.textMuted,
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.9,
    marginTop: 4,
  },
  shareBtnText: { color: GlassColors.accent, fontSize: 12.5, fontWeight: "800" },
  secondaryBtnText: { color: GlassColors.text, fontSize: 13.5, fontWeight: "700" },
  dangerBtnText: { color: GlassColors.danger, fontSize: 13.5, fontWeight: "700" },
  summaryBox: { padding: 13, gap: 6 },
  summaryTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  itemsWrap: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.08)",
    gap: 5,
  },
  itemRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  itemText: { color: GlassColors.textSecondary, fontSize: 12.5, flex: 1 },
  itemAmt: { color: GlassColors.text, fontSize: 12.5, fontWeight: "700" },
});
