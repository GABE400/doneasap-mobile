import React, { useEffect, useState } from "react";
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Plus, X, FileText, Receipt, Wallet } from "lucide-react-native";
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

type SubTab = "invoices" | "quotes" | "expenses";

export default function FinanceScreen() {
  const bottomPad = useLiquidTabBottomPadding();
  const { user, isOnline, syncVersion, triggerSync, refreshLocalCounters } = useAuth();
  const [activeTab, setActiveTab] = useState<SubTab>("invoices");
  const [invoices, setInvoices] = useState<LocalInvoice[]>([]);
  const [quotes, setQuotes] = useState<LocalQuote[]>([]);
  const [expenses, setExpenses] = useState<LocalExpense[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [partyName, setPartyName] = useState("");
  const [email, setEmail] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Operations");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    Promise.all([listLocalInvoices(), listLocalQuotes(), listLocalExpenses()])
      .then(([inv, qt, exp]) => {
        setInvoices(inv);
        setQuotes(qt);
        setExpenses(exp);
      })
      .catch(() => {});
  }, [syncVersion]);

  const currency = user?.baseCurrency || "USD";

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
    if (s === "PAID" || s === "ACCEPTED") return GlassColors.success;
    if (s === "OVERDUE") return "#F87171";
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
              Invoices, Quotations &amp; Expenses (Offline-Ready)
            </Text>
          </View>
          <GlassPill variant="accent" onPress={() => setModalOpen(true)} style={styles.addPill}>
            <Plus size={15} color={GlassColors.accent} />
            <Text style={styles.addBtnText}>New</Text>
          </GlassPill>
        </View>

        <GlassCard radius={999} style={styles.segmentRow}>
          {(
            [
              { id: "invoices", label: `Invoices (${invoices.length})`, Icon: Receipt },
              { id: "quotes", label: `Quotes (${quotes.length})`, Icon: FileText },
              { id: "expenses", label: `Expenses (${expenses.length})`, Icon: Wallet },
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
            <GlassCard radius={20} style={styles.card}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.client_name}
                </Text>
                <Text style={styles.cardSub} numberOfLines={1}>
                  {item.invoice_number} ·{" "}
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
      ) : (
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
});
