import React, { useEffect, useState } from "react";
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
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

type SubTab = "invoices" | "quotes" | "expenses";

export default function FinanceScreen() {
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
    if (s === "PAID" || s === "ACCEPTED") return "#34D399";
    if (s === "OVERDUE") return "#F87171";
    return "#FACC15";
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Finance</Text>
            <Text style={styles.subtitle}>Invoices, Quotations &amp; Expenses (Offline-Ready)</Text>
          </View>
          <Pressable onPress={() => setModalOpen(true)} style={styles.addBtn}>
            <Plus size={16} color="#040508" />
            <Text style={styles.addBtnText}>New</Text>
          </Pressable>
        </View>

        <View style={styles.segmentRow}>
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
                <Icon size={13} color={active ? "#040508" : "#94A3B8"} />
                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {activeTab === "invoices" ? (
        <FlatList
          data={invoices}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>No invoices yet. Tap New to draft one offline.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{item.client_name}</Text>
                <Text style={styles.cardSub}>
                  {item.invoice_number} ·{" "}
                  <Text style={{ color: statusColor(item.status), fontWeight: "700" }}>
                    {item.status}
                  </Text>
                </Text>
              </View>
              <Text style={styles.amount}>
                {item.currency} {Number(item.amount || 0).toLocaleString()}
              </Text>
            </View>
          )}
        />
      ) : activeTab === "quotes" ? (
        <FlatList
          data={quotes}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>No quotations yet. Tap New to create one offline.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{item.client_name}</Text>
                <Text style={styles.cardSub}>
                  {item.quote_number} ·{" "}
                  <Text style={{ color: statusColor(item.status), fontWeight: "700" }}>
                    {item.status}
                  </Text>
                </Text>
              </View>
              <Text style={styles.amount}>
                {item.currency} {Number(item.amount || 0).toLocaleString()}
              </Text>
            </View>
          )}
        />
      ) : (
        <FlatList
          data={expenses}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>No expenses logged yet. Tap New to log an expense.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{item.vendor}</Text>
                <Text style={styles.cardSub}>
                  {item.category || "Operations"} · {item.date || "Recent"}
                </Text>
              </View>
              <Text style={[styles.amount, { color: "#FCA5A5" }]}>
                -{item.currency} {Number(item.amount || 0).toLocaleString()}
              </Text>
            </View>
          )}
        />
      )}

      <Modal visible={modalOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {activeTab === "invoices"
                  ? "New Invoice (Offline-Ready)"
                  : activeTab === "quotes"
                  ? "New Quotation (Offline-Ready)"
                  : "Log Expense (Offline-Ready)"}
              </Text>
              <Pressable onPress={() => setModalOpen(false)}>
                <X size={20} color="#94A3B8" />
              </Pressable>
            </View>

            <TextInput
              value={partyName}
              onChangeText={setPartyName}
              placeholder={activeTab === "expenses" ? "Vendor / Supplier *" : "Client Name *"}
              placeholderTextColor="#64748B"
              style={styles.input}
            />
            {activeTab !== "expenses" ? (
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="Client Email (optional)"
                placeholderTextColor="#64748B"
                keyboardType="email-address"
                autoCapitalize="none"
                style={styles.input}
              />
            ) : (
              <TextInput
                value={category}
                onChangeText={setCategory}
                placeholder="Category (e.g. Fuel, Hosting, Rent)"
                placeholderTextColor="#64748B"
                style={styles.input}
              />
            )}
            <TextInput
              value={amount}
              onChangeText={setAmount}
              placeholder={`Amount (${currency}) *`}
              placeholderTextColor="#64748B"
              keyboardType="decimal-pad"
              style={styles.input}
            />
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Line item description / notes"
              placeholderTextColor="#64748B"
              multiline
              style={[styles.input, { minHeight: 72, textAlignVertical: "top" }]}
            />
            <Pressable onPress={handleSave} style={styles.saveBtn}>
              <Text style={styles.saveBtnText}>Save &amp; Queue Sync</Text>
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
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#94A3B8", fontSize: 12, marginTop: 2 },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FACC15",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  addBtnText: { color: "#040508", fontSize: 13, fontWeight: "800" },
  segmentRow: { flexDirection: "row", gap: 6 },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  segmentBtnActive: { backgroundColor: "#FACC15", borderColor: "#FACC15" },
  segmentText: { color: "#94A3B8", fontSize: 11, fontWeight: "700" },
  segmentTextActive: { color: "#040508" },
  list: { paddingHorizontal: 16, paddingBottom: 40 },
  emptyBox: {
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 16,
    padding: 20,
    marginTop: 10,
  },
  emptyText: { color: "#94A3B8", fontSize: 13 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
  },
  cardTitle: { color: "#F8FAFC", fontSize: 14, fontWeight: "700" },
  cardSub: { color: "#94A3B8", fontSize: 11, marginTop: 3 },
  amount: { color: "#FACC15", fontSize: 14, fontWeight: "800" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#0C101A",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    gap: 12,
    borderTopWidth: 1,
    borderColor: "#1E293B",
  },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  modalTitle: { color: "#F8FAFC", fontSize: 16, fontWeight: "800" },
  input: {
    backgroundColor: "#06080F",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#F8FAFC",
    fontSize: 14,
  },
  saveBtn: {
    backgroundColor: "#FACC15",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  saveBtnText: { color: "#040508", fontSize: 15, fontWeight: "800" },
});
