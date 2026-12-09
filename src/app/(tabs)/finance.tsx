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
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  Plus,
  X,
  FileText,
  Receipt,
  Wallet,
  FileSignature,
  Share2,
  CheckCircle2,
  WifiOff,
} from "lucide-react-native";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  listLocalExpenses,
  listLocalInvoices,
  listLocalQuotes,
  type LocalExpense,
  type LocalInvoice,
  type LocalQuote,
} from "@/lib/db";
import {
  enqueueOfflineExpenseCreate,
  enqueueOfflineInvoiceCreate,
  enqueueOfflineQuoteCreate,
} from "@/lib/sync";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  GlassPill,
  GlassSheet,
  LiquidScreen,
  useLiquidTabBottomPadding,
} from "@/components/liquid-glass";

type SubTab = "invoices" | "quotes" | "expenses" | "contracts";

interface RemoteContract {
  id: string;
  title: string;
  client: string;
  type?: string;
  value?: string;
  currency?: string;
  status?: string;
  signing_token?: string | null;
  signed_at?: string | null;
}

export default function FinanceScreen() {
  const bottomPad = useLiquidTabBottomPadding();
  const { user, isOnline, syncVersion, triggerSync, refreshLocalCounters } = useAuth();
  const [activeTab, setActiveTab] = useState<SubTab>("invoices");
  const [invoices, setInvoices] = useState<LocalInvoice[]>([]);
  const [quotes, setQuotes] = useState<LocalQuote[]>([]);
  const [expenses, setExpenses] = useState<LocalExpense[]>([]);
  const [contracts, setContracts] = useState<RemoteContract[]>([]);
  const [loadingContracts, setLoadingContracts] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [partyName, setPartyName] = useState("");
  const [email, setEmail] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Operations");
  const [notes, setNotes] = useState("");

  // Invoice Payment & Share Modal
  const [selectedInvoice, setSelectedInvoice] = useState<LocalInvoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Mobile Money / Bank Transfer");
  const [recordingPayment, setRecordingPayment] = useState(false);

  useEffect(() => {
    Promise.all([listLocalInvoices(), listLocalQuotes(), listLocalExpenses()])
      .then(([inv, qt, exp]) => {
        setInvoices(inv);
        setQuotes(qt);
        setExpenses(exp);
      })
      .catch(() => {});
  }, [syncVersion]);

  const loadContracts = useCallback(async () => {
    if (!isOnline) return;
    setLoadingContracts(true);
    try {
      const res = await apiFetch<{ contracts?: RemoteContract[] }>("/api/contracts");
      if (res.ok && Array.isArray(res.data?.contracts)) {
        setContracts(res.data.contracts);
      }
    } finally {
      setLoadingContracts(false);
    }
  }, [isOnline]);

  useEffect(() => {
    if (activeTab === "contracts" && isOnline) {
      loadContracts();
    }
  }, [activeTab, isOnline, loadContracts]);

  const currency = user?.baseCurrency || "USD";

  const handleShareContractLink = async (contract: RemoteContract) => {
    if (!contract.signing_token) {
      Alert.alert("No Signing Link", "Open this contract on doneasap.app to generate a signing link.");
      return;
    }
    const signUrl = `https://doneasap.app/sign/${contract.signing_token}`;
    await Share.share({
      title: `${contract.title} — Client E-Signature`,
      message: `Hi ${contract.client}, please review and sign "${contract.title}" (${contract.value || "Agreement"}) securely here:\n${signUrl}`,
      url: signUrl,
    }).catch(() => {});
  };

  const handleShareInvoice = async (inv: LocalInvoice) => {
    await Share.share({
      title: `Invoice ${inv.invoice_number}`,
      message: `Invoice ${inv.invoice_number} for ${inv.client_name}\nAmount: ${inv.currency} ${Number(inv.amount || 0).toLocaleString()}\nStatus: ${inv.status}\nSent via DoneAsap`,
    }).catch(() => {});
  };

  const handleRecordPayment = async (markFull: boolean) => {
    if (!selectedInvoice) return;
    if (!isOnline) {
      Alert.alert("Offline", "Reconnect to the internet to record invoice payments.");
      return;
    }
    if (selectedInvoice.id.startsWith("local_")) {
      Alert.alert("Syncing Invoice", "Tap Sync first so this offline invoice gets a cloud ID before recording payment.");
      return;
    }

    let payload: Record<string, unknown>;
    if (markFull) {
      payload = { status: "PAID", paymentMethod: paymentMethod.trim() || "Bank Transfer" };
    } else {
      const parsed = Number(paymentAmount.replace(/[^0-9.]/g, ""));
      if (!Number.isFinite(parsed) || parsed <= 0) {
        Alert.alert("Invalid Amount", "Enter a valid partial payment amount greater than 0.");
        return;
      }
      payload = {
        paymentAmount: parsed,
        paymentMethod: paymentMethod.trim() || "Bank Transfer",
      };
    }

    setRecordingPayment(true);
    try {
      const res = await apiFetch(`/api/invoices/${selectedInvoice.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        Alert.alert("Payment Error", res.error || "Could not record invoice payment.");
        return;
      }
      setSelectedInvoice(null);
      setPaymentAmount("");
      await triggerSync().catch(() => {});
      Alert.alert(
        markFull ? "Invoice Marked Paid" : "Payment Recorded",
        markFull
          ? `${selectedInvoice.invoice_number} is now marked PAID and synced.`
          : `Partial payment recorded on ${selectedInvoice.invoice_number}.`
      );
    } finally {
      setRecordingPayment(false);
    }
  };

  const handleSave = async () => {
    const numAmt = Number(amount.replace(/[^0-9.]/g, ""));
    if (!partyName.trim() || !Number.isFinite(numAmt) || numAmt <= 0) {
      Alert.alert("Missing Fields", "Enter a name/vendor and a valid amount greater than 0.");
      return;
    }

    if (activeTab === "invoices") {
      await enqueueOfflineInvoiceCreate({
        clientName: partyName.trim(),
        clientEmail: email.trim() || undefined,
        amount: numAmt,
        currency,
        notes: notes.trim() || undefined,
      });
    } else if (activeTab === "quotes") {
      await enqueueOfflineQuoteCreate({
        clientName: partyName.trim(),
        clientEmail: email.trim() || undefined,
        amount: numAmt,
        currency,
        notes: notes.trim() || undefined,
      });
    } else {
      await enqueueOfflineExpenseCreate({
        vendor: partyName.trim(),
        category: category.trim() || "Operations",
        amount: numAmt,
        currency,
        notes: notes.trim() || undefined,
      });
    }

    setPartyName("");
    setEmail("");
    setAmount("");
    setNotes("");
    setModalOpen(false);
    await refreshLocalCounters();
    if (isOnline) {
      triggerSync().catch(() => {});
    }
  };

  const statusColor = (status: string) => {
    const s = status.toUpperCase();
    if (s === "PAID" || s === "ACCEPTED" || s === "SIGNED") return GlassColors.success;
    if (s === "OVERDUE" || s === "DECLINED") return "#F87171";
    return GlassColors.accent;
  };

  return (
    <LiquidScreen edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerTextWrap}>
            <Text style={styles.title} numberOfLines={1}>
              Finance
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              Invoices, Quotes, Expenses &amp; Contracts
            </Text>
          </View>
          {activeTab !== "contracts" ? (
            <GlassPill variant="accent" onPress={() => setModalOpen(true)} style={styles.addPill}>
              <Plus size={15} color={GlassColors.accent} />
              <Text style={styles.addBtnText}>New</Text>
            </GlassPill>
          ) : null}
        </View>

        <GlassCard radius={999} style={styles.segmentRow}>
          {(
            [
              { id: "invoices", label: "Invoices", Icon: Receipt },
              { id: "quotes", label: "Quotes", Icon: FileText },
              { id: "expenses", label: "Expenses", Icon: Wallet },
              { id: "contracts", label: "Contracts", Icon: FileSignature },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <Pressable
                key={id}
                onPress={() => setActiveTab(id)}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
              >
                <Icon
                  size={13}
                  color={active ? GlassColors.accentDark : GlassColors.textSecondary}
                />
                <Text
                  style={[styles.segmentText, active && styles.segmentTextActive]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </GlassCard>
      </View>

      {activeTab === "invoices" ? (
        <FlatList
          data={invoices}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
              <Text style={styles.emptyText}>No invoices yet. Tap New to draft one offline.</Text>
            </GlassCard>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                setSelectedInvoice(item);
                setPaymentAmount("");
              }}
              style={({ pressed }) => [pressed && { opacity: 0.85 }]}
            >
              <GlassCard radius={20} interactive style={styles.card}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {item.client_name}
                  </Text>
                  <Text style={styles.cardSub} numberOfLines={1}>
                    {item.invoice_number} ·{" "}
                    <Text style={{ color: statusColor(item.status), fontWeight: "700" }}>
                      {item.status}
                    </Text>
                    {" · Tap for payment"}
                  </Text>
                </View>
                <Text style={styles.amount}>
                  {item.currency} {Number(item.amount || 0).toLocaleString()}
                </Text>
              </GlassCard>
            </Pressable>
          )}
        />
      ) : activeTab === "quotes" ? (
        <FlatList
          data={quotes}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
              <Text style={styles.emptyText}>No quotations yet. Tap New to create one offline.</Text>
            </GlassCard>
          }
          renderItem={({ item }) => (
            <GlassCard radius={20} style={styles.card}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.client_name}
                </Text>
                <Text style={styles.cardSub} numberOfLines={1}>
                  {item.quote_number} ·{" "}
                  <Text style={{ color: statusColor(item.status), fontWeight: "700" }}>
                    {item.status}
                  </Text>
                </Text>
              </View>
              <Text style={styles.amount}>
                {item.currency} {Number(item.amount || 0).toLocaleString()}
              </Text>
            </GlassCard>
          )}
        />
      ) : activeTab === "expenses" ? (
        <FlatList
          data={expenses}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
              <Text style={styles.emptyText}>No expenses logged yet. Tap New to log an expense.</Text>
            </GlassCard>
          }
          renderItem={({ item }) => (
            <GlassCard radius={20} style={styles.card}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.vendor}
                </Text>
                <Text style={styles.cardSub} numberOfLines={1}>
                  {item.category || "Operations"} · {item.date || "Recent"}
                </Text>
              </View>
              <Text style={[styles.amount, { color: GlassColors.danger }]}>
                -{item.currency} {Number(item.amount || 0).toLocaleString()}
              </Text>
            </GlassCard>
          )}
        />
      ) : !isOnline ? (
        <GlassCard variant="warning" style={styles.offlineBox}>
          <WifiOff size={22} color={GlassColors.warning} />
          <Text style={styles.offlineTitle}>Internet Required for Contracts</Text>
          <Text style={styles.offlineText}>
            Contracts &amp; client e-signature links sync live from doneasap.app. Reconnect to view
            or share signing links.
          </Text>
        </GlassCard>
      ) : (
        <FlatList
          data={contracts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={loadingContracts}
              onRefresh={loadContracts}
              tintColor={GlassColors.accent}
            />
          }
          ListEmptyComponent={
            loadingContracts ? (
              <ActivityIndicator color={GlassColors.accent} style={{ marginTop: 32 }} />
            ) : (
              <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  No contracts or SOWs yet. Ask your AI Agent in the AI tab to draft one!
                </Text>
              </GlassCard>
            )
          }
          renderItem={({ item }) => (
            <GlassCard radius={20} style={styles.contractCard}>
              <View style={styles.contractTop}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.cardSub} numberOfLines={1}>
                    {item.client} · {item.type || "SOW"} ·{" "}
                    <Text style={{ color: statusColor(item.status || "DRAFT"), fontWeight: "700" }}>
                      {(item.status || "DRAFT").replace("_", " ").toUpperCase()}
                    </Text>
                  </Text>
                </View>
                {item.value ? (
                  <Text style={styles.amount} numberOfLines={1}>
                    {item.value}
                  </Text>
                ) : null}
              </View>
              {item.signing_token ? (
                <GlassButton
                  variant="secondary"
                  onPress={() => handleShareContractLink(item)}
                  style={{ paddingVertical: 9 }}
                >
                  <Share2 size={13} color={GlassColors.accent} />
                  <Text style={styles.shareBtnText}>Share Client E-Sign Link</Text>
                </GlassButton>
              ) : null}
            </GlassCard>
          )}
        />
      )}

      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {activeTab === "invoices"
                  ? "New Invoice (Offline-Ready)"
                  : activeTab === "quotes"
                  ? "New Quotation (Offline-Ready)"
                  : "Log Expense (Offline-Ready)"}
              </Text>
              <GlassPill onPress={() => setModalOpen(false)} style={styles.closePill}>
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 12, paddingBottom: 4 }}
            >
              <GlassInput
                value={partyName}
                onChangeText={setPartyName}
                placeholder={activeTab === "expenses" ? "Vendor / Supplier *" : "Client Name *"}
              />
              {activeTab !== "expenses" ? (
                <GlassInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="Client Email (optional)"
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              ) : (
                <GlassInput
                  value={category}
                  onChangeText={setCategory}
                  placeholder="Category (e.g. Fuel, Hosting, Rent)"
                />
              )}
              <GlassInput
                value={amount}
                onChangeText={setAmount}
                placeholder={`Amount (${currency}) *`}
                keyboardType="decimal-pad"
              />
              <GlassInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Line item description / notes"
                multiline
                style={{ minHeight: 76, textAlignVertical: "top" }}
              />
              <GlassButton onPress={handleSave} style={{ marginTop: 4 }}>
                <Text style={styles.saveBtnText}>Save &amp; Sync</Text>
              </GlassButton>
            </ScrollView>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>
      {/* Invoice Payment & Share Modal */}
      <Modal
        visible={Boolean(selectedInvoice)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!recordingPayment) setSelectedInvoice(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {selectedInvoice?.invoice_number || "Invoice Actions"}
              </Text>
              <GlassPill
                onPress={() => !recordingPayment && setSelectedInvoice(null)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            {selectedInvoice ? (
              <View style={{ gap: 12 }}>
                <GlassCard variant="clear" radius={16} style={{ padding: 14, gap: 4 }}>
                  <Text style={styles.cardTitle}>{selectedInvoice.client_name}</Text>
                  <Text style={styles.cardSub}>
                    Total: {selectedInvoice.currency}{" "}
                    {Number(selectedInvoice.amount || 0).toLocaleString()} · Status:{" "}
                    {selectedInvoice.status}
                  </Text>
                </GlassCard>

                <GlassButton
                  variant="secondary"
                  onPress={() => handleShareInvoice(selectedInvoice)}
                >
                  <Share2 size={14} color={GlassColors.accent} />
                  <Text style={styles.shareBtnText}>Share Invoice Summary</Text>
                </GlassButton>

                {selectedInvoice.status.toUpperCase() !== "PAID" ? (
                  <>
                    <GlassInput
                      value={paymentAmount}
                      onChangeText={setPaymentAmount}
                      placeholder={`Partial payment amount (${selectedInvoice.currency})`}
                      keyboardType="decimal-pad"
                    />
                    <GlassInput
                      value={paymentMethod}
                      onChangeText={setPaymentMethod}
                      placeholder="Payment method (e.g. Mobile Money, Bank, Cash)"
                    />
                    <GlassButton
                      variant="secondary"
                      onPress={() => handleRecordPayment(false)}
                      disabled={recordingPayment}
                    >
                      <Text style={styles.secondaryBtnText}>Record Partial Payment</Text>
                    </GlassButton>
                    <GlassButton
                      variant="success"
                      onPress={() => handleRecordPayment(true)}
                      disabled={recordingPayment}
                    >
                      {recordingPayment ? (
                        <ActivityIndicator color={GlassColors.success} />
                      ) : (
                        <>
                          <CheckCircle2 size={15} color={GlassColors.success} />
                          <Text style={styles.paidBtnText}>Mark Paid in Full</Text>
                        </>
                      )}
                    </GlassButton>
                  </>
                ) : null}
              </View>
            ) : null}
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  headerTextWrap: { flex: 1, minWidth: 0 },
  title: { color: GlassColors.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 12, marginTop: 2 },
  addPill: { paddingHorizontal: 14, paddingVertical: 8, flexShrink: 0 },
  addBtnText: { color: GlassColors.accent, fontSize: 12.5, fontWeight: "800" },
  segmentRow: { flexDirection: "row", padding: 4, gap: 4 },
  segmentBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 999,
  },
  segmentBtnActive: { backgroundColor: GlassColors.accent },
  segmentText: { color: GlassColors.textSecondary, fontSize: 11, fontWeight: "700", flexShrink: 1 },
  segmentTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  list: { paddingHorizontal: 16 },
  emptyBox: { padding: 20, marginTop: 8 },
  emptyText: { color: GlassColors.textSecondary, fontSize: 13 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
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
  closePill: { width: 32, height: 32, paddingHorizontal: 0, paddingVertical: 0 },
  saveBtnText: { color: GlassColors.accentDark, fontSize: 15, fontWeight: "800" },
  contractCard: { padding: 15, marginBottom: 10, gap: 10 },
  contractTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  shareBtnText: { color: GlassColors.accent, fontSize: 13, fontWeight: "800" },
  secondaryBtnText: { color: GlassColors.text, fontSize: 13.5, fontWeight: "700" },
  paidBtnText: { color: GlassColors.success, fontSize: 14, fontWeight: "800" },
  offlineBox: {
    marginHorizontal: 16,
    padding: 22,
    alignItems: "center",
    gap: 8,
  },
  offlineTitle: { color: GlassColors.warning, fontSize: 15, fontWeight: "800" },
  offlineText: { color: GlassColors.textSecondary, fontSize: 12.5, textAlign: "center", lineHeight: 18 },
});
