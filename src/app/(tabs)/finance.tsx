import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { useLocalSearchParams } from "expo-router";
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
  Eye,
  Download,
  Trash2,
  Save,
  ArrowRightLeft,
  Bell,
  Mail,
  Target,
  Lock,
  PieChart,
} from "lucide-react-native";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  deleteLocalRecord,
  listLocalClients,
  listLocalExpenses,
  listLocalInvoices,
  listLocalQuotes,
  listLocalReceipts,
  type LocalClient,
  type LocalExpense,
  type LocalInvoice,
  type LocalQuote,
  type LocalReceipt,
} from "@/lib/db";
import { useExpenseCategories } from "@/lib/expense-categories";
import {
  formatCategoryLabel,
  formatMoney,
  slugifyCategory,
} from "@/lib/finance-types";
import type { MetricInvoice, MetricReceipt } from "@/lib/finance-metrics";
import { SpendBreakdownCard } from "@/components/finance/spend-breakdown-card";
import { AnnualTargetPanel } from "@/components/finance/annual-target-panel";
import { EmployeePayrollVault } from "@/components/finance/employee-payroll-vault";
import {
  enqueueOfflineExpenseCreate,
  enqueueOfflineInvoiceCreate,
  enqueueOfflineQuoteCreate,
} from "@/lib/sync";
import {
  downloadContractPdf,
  downloadRemotePdf,
  getDocumentUrl,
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
  useLiquidTabBottomPadding,
} from "@/components/liquid-glass";

type SubTab = "invoices" | "quotes" | "expenses" | "contracts";
type ExpenseSection = "spend" | "targets" | "payroll";

interface RemoteContract {
  id: string;
  title: string;
  client: string;
  type?: string;
  value?: string;
  currency?: string;
  status?: string;
  content?: string;
  signing_token?: string | null;
  signed_at?: string | null;
}

export default function FinanceScreen() {
  const bottomPad = useLiquidTabBottomPadding();
  const params = useLocalSearchParams<{ tab?: string; section?: string }>();
  const { user, isOnline, syncVersion, triggerSync, refreshLocalCounters } = useAuth();
  const [activeTab, setActiveTab] = useState<SubTab>(() =>
    params.tab === "invoices" ||
    params.tab === "quotes" ||
    params.tab === "expenses" ||
    params.tab === "contracts"
      ? params.tab
      : "invoices"
  );
  const [expenseSection, setExpenseSection] = useState<ExpenseSection>(() =>
    params.section === "spend" ||
    params.section === "targets" ||
    params.section === "payroll"
      ? params.section
      : "spend"
  );
  const routeParamKey = `${params.tab || ""}:${params.section || ""}`;
  const [lastRouteParamKey, setLastRouteParamKey] = useState(routeParamKey);
  if (routeParamKey !== lastRouteParamKey) {
    setLastRouteParamKey(routeParamKey);
    if (
      params.tab === "invoices" ||
      params.tab === "quotes" ||
      params.tab === "expenses" ||
      params.tab === "contracts"
    ) {
      setActiveTab(params.tab);
    }
    if (
      params.section === "spend" ||
      params.section === "targets" ||
      params.section === "payroll"
    ) {
      setExpenseSection(params.section);
    }
  }
  const [invoices, setInvoices] = useState<LocalInvoice[]>([]);
  const [quotes, setQuotes] = useState<LocalQuote[]>([]);
  const [expenses, setExpenses] = useState<LocalExpense[]>([]);
  const [receipts, setReceipts] = useState<LocalReceipt[]>([]);
  const [remoteInvoices, setRemoteInvoices] = useState<MetricInvoice[] | null>(null);
  const [remoteReceipts, setRemoteReceipts] = useState<MetricReceipt[] | null>(null);
  const [clients, setClients] = useState<LocalClient[]>([]);
  const [contracts, setContracts] = useState<RemoteContract[]>([]);
  const [loadingContracts, setLoadingContracts] = useState(false);

  // Spend Breakdown category filter & synced category manager
  const {
    categories: expenseCategories,
    hiddenCount: hiddenCategoryCount,
    addCategory: addExpenseCategory,
    deleteCategory: deleteExpenseCategory,
    restoreDefaultCategories,
  } = useExpenseCategories(expenses);
  const [selectedExpenseCategory, setSelectedExpenseCategory] = useState<string | null>(null);
  const [inlineCategoryDraft, setInlineCategoryDraft] = useState("");
  const [showInlineCategoryAdd, setShowInlineCategoryAdd] = useState(false);

  // Create Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [partyName, setPartyName] = useState("");
  const [email, setEmail] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("operations");
  const [notes, setNotes] = useState("");

  // Invoice Detail / Edit / Payment / Download Modal
  const [selectedInvoice, setSelectedInvoice] = useState<LocalInvoice | null>(null);
  const [invEditClient, setInvEditClient] = useState("");
  const [invEditEmail, setInvEditEmail] = useState("");
  const [invEditAmount, setInvEditAmount] = useState("");
  const [invEditNotes, setInvEditNotes] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Mobile Money / Bank Transfer");
  const [busyInvoice, setBusyInvoice] = useState(false);

  // Quote Detail / Edit / Download / Convert Modal
  const [selectedQuote, setSelectedQuote] = useState<LocalQuote | null>(null);
  const [qtEditClient, setQtEditClient] = useState("");
  const [qtEditAmount, setQtEditAmount] = useState("");
  const [qtEditNotes, setQtEditNotes] = useState("");
  const [busyQuote, setBusyQuote] = useState(false);

  // Contract View / Edit / Download / Delete Modal
  const [selectedContract, setSelectedContract] = useState<RemoteContract | null>(null);
  const [ctrEditTitle, setCtrEditTitle] = useState("");
  const [ctrEditValue, setCtrEditValue] = useState("");
  const [ctrEditContent, setCtrEditContent] = useState("");
  const [busyContract, setBusyContract] = useState(false);

  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const activeCategoryId = useMemo(() => {
    const slug = slugifyCategory(category || "operations");
    if (expenseCategories.some((c) => c.id === slug)) return slug;
    return expenseCategories[0]?.id || "operations";
  }, [category, expenseCategories]);

  useEffect(() => {
    Promise.all([
      listLocalInvoices(5000),
      listLocalQuotes(5000),
      listLocalExpenses(5000),
      listLocalReceipts(5000),
      listLocalClients(),
    ])
      .then(([inv, qt, exp, rcp, cli]) => {
        setInvoices(inv);
        setQuotes(qt);
        setExpenses(exp);
        setReceipts(rcp);
        setClients(cli);
      })
      .catch(() => {});
  }, [syncVersion]);

  useEffect(() => {
    if (!isOnline || activeTab !== "expenses") return;
    let active = true;
    Promise.all([
      apiFetch<{ invoices?: MetricInvoice[] }>("/api/invoices"),
      apiFetch<{ receipts?: MetricReceipt[] }>("/api/receipts"),
    ])
      .then(([invRes, rcpRes]) => {
        if (!active) return;
        if (invRes.ok && Array.isArray(invRes.data?.invoices)) {
          setRemoteInvoices(invRes.data.invoices);
        }
        if (rcpRes.ok && Array.isArray(rcpRes.data?.receipts)) {
          setRemoteReceipts(rcpRes.data.receipts);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeTab, isOnline, syncVersion]);

  const filteredExpenses = useMemo(() => {
    if (!selectedExpenseCategory) return expenses;
    return expenses.filter(
      (e) => slugifyCategory(e.category || "operations") === selectedExpenseCategory
    );
  }, [expenses, selectedExpenseCategory]);

  const metricInvoices: MetricInvoice[] = remoteInvoices ?? invoices;
  const metricReceipts: MetricReceipt[] = remoteReceipts ?? receipts;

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
    if (activeTab !== "contracts" || !isOnline) return;
    let active = true;
    apiFetch<{ contracts?: RemoteContract[] }>("/api/contracts")
      .then((res) => {
        if (active && res.ok && Array.isArray(res.data?.contracts)) {
          setContracts(res.data.contracts);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeTab, isOnline]);

  const currency = user?.baseCurrency || "USD";

  const handleSaveNew = async () => {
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
        category: activeCategoryId,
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

  // --- Invoice Handlers ---
  const openInvoiceSheet = (inv: LocalInvoice) => {
    setSelectedInvoice(inv);
    setInvEditClient(inv.client_name || "");
    setInvEditEmail(inv.client_email || "");
    setInvEditAmount(String(inv.amount ?? ""));
    setInvEditNotes(inv.notes || "");
    setPaymentAmount("");
  };

  const handleUpdateInvoice = async () => {
    if (!selectedInvoice) return;
    if (!isOnline || selectedInvoice.id.startsWith("local_")) {
      Alert.alert("Sync Required", "Connect online and sync first before editing this invoice.");
      return;
    }
    const numAmt = Number(invEditAmount.replace(/[^0-9.]/g, ""));
    if (!invEditClient.trim() || !Number.isFinite(numAmt) || numAmt <= 0) {
      Alert.alert("Invalid Input", "Enter a valid client name and amount > 0.");
      return;
    }
    setBusyInvoice(true);
    try {
      const res = await apiFetch(`/api/invoices/${selectedInvoice.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          clientName: invEditClient.trim(),
          clientEmail: invEditEmail.trim() || undefined,
          amount: numAmt,
          notes: invEditNotes.trim(),
        }),
      });
      if (!res.ok) {
        Alert.alert("Update Failed", res.error || "Could not update invoice.");
        return;
      }
      setSelectedInvoice(null);
      await triggerSync().catch(() => {});
      Alert.alert("Invoice Updated", "Changes saved and synced.");
    } finally {
      setBusyInvoice(false);
    }
  };

  const handleSendInvoiceReminder = async () => {
    if (!selectedInvoice) return;
    if (!isOnline || selectedInvoice.id.startsWith("local_")) {
      Alert.alert("Sync Required", "Connect online and sync first to send a payment reminder.");
      return;
    }
    setBusyInvoice(true);
    try {
      const res = await apiFetch<{ message?: string }>(`/api/invoices/${selectedInvoice.id}/remind`, {
        method: "POST",
      });
      if (!res.ok) {
        Alert.alert("Reminder Failed", res.error || "Add a client email and save edits first.");
        return;
      }
      Alert.alert(
        "Reminder Sent",
        res.data?.message || `Payment reminder sent for ${selectedInvoice.invoice_number}.`
      );
    } finally {
      setBusyInvoice(false);
    }
  };

  const handleRecordPayment = async (markFull: boolean) => {
    if (!selectedInvoice) return;
    if (!isOnline || selectedInvoice.id.startsWith("local_")) {
      Alert.alert("Sync Required", "Connect online and sync first before recording payment.");
      return;
    }
    let payload: Record<string, unknown>;
    if (markFull) {
      payload = { status: "PAID", paymentMethod: paymentMethod.trim() || "Bank Transfer" };
    } else {
      const parsed = Number(paymentAmount.replace(/[^0-9.]/g, ""));
      if (!Number.isFinite(parsed) || parsed <= 0) {
        Alert.alert("Invalid Amount", "Enter a valid partial payment amount > 0.");
        return;
      }
      payload = { paymentAmount: parsed, paymentMethod: paymentMethod.trim() || "Bank Transfer" };
    }
    setBusyInvoice(true);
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
      await triggerSync().catch(() => {});
      Alert.alert(markFull ? "Invoice Marked Paid" : "Payment Recorded", "Synced with DoneAsap.");
    } finally {
      setBusyInvoice(false);
    }
  };

  const handleDeleteInvoice = () => {
    if (!selectedInvoice) return;
    Alert.alert(
      `Delete ${selectedInvoice.invoice_number}?`,
      "This permanently removes the invoice.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            if (!selectedInvoice.id.startsWith("local_")) {
              if (!isOnline) {
                Alert.alert("Offline", "Reconnect to delete synced invoices.");
                return;
              }
              setBusyInvoice(true);
              const res = await apiFetch(`/api/invoices/${selectedInvoice.id}`, {
                method: "DELETE",
              });
              setBusyInvoice(false);
              if (!res.ok) {
                Alert.alert("Delete Failed", res.error || "Could not delete invoice.");
                return;
              }
            }
            await deleteLocalRecord("invoices", selectedInvoice.id);
            setSelectedInvoice(null);
            await refreshLocalCounters();
          },
        },
      ]
    );
  };

  // --- Quote Handlers ---
  const openQuoteSheet = (qt: LocalQuote) => {
    setSelectedQuote(qt);
    setQtEditClient(qt.client_name || "");
    setQtEditAmount(String(qt.amount ?? ""));
    setQtEditNotes(qt.notes || "");
  };

  const handleUpdateQuote = async () => {
    if (!selectedQuote) return;
    if (!isOnline || selectedQuote.id.startsWith("local_")) {
      Alert.alert("Sync Required", "Connect online and sync first before editing this quote.");
      return;
    }
    const numAmt = Number(qtEditAmount.replace(/[^0-9.]/g, ""));
    if (!qtEditClient.trim() || !Number.isFinite(numAmt) || numAmt <= 0) {
      Alert.alert("Invalid Input", "Enter a valid client name and amount > 0.");
      return;
    }
    setBusyQuote(true);
    try {
      const res = await apiFetch(`/api/quotes/${selectedQuote.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          clientName: qtEditClient.trim(),
          amount: numAmt,
          notes: qtEditNotes.trim(),
        }),
      });
      if (!res.ok) {
        Alert.alert("Update Failed", res.error || "Could not update quote.");
        return;
      }
      setSelectedQuote(null);
      await triggerSync().catch(() => {});
      Alert.alert("Quote Updated", "Changes saved and synced.");
    } finally {
      setBusyQuote(false);
    }
  };

  const handleConvertQuoteToInvoice = async () => {
    if (!selectedQuote) return;
    if (!isOnline || selectedQuote.id.startsWith("local_")) {
      Alert.alert("Sync Required", "Connect online and sync first to convert this quote.");
      return;
    }
    setBusyQuote(true);
    try {
      const res = await apiFetch(`/api/quotes/${selectedQuote.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "convert_to_invoice" }),
      });
      if (!res.ok) {
        Alert.alert("Conversion Failed", res.error || "Could not convert quote to invoice.");
        return;
      }
      setSelectedQuote(null);
      await triggerSync().catch(() => {});
      Alert.alert("Converted!", "A new invoice has been generated from this quotation.");
    } finally {
      setBusyQuote(false);
    }
  };

  const handleUpdateQuoteStatus = async (nextStatus: "DRAFT" | "SENT" | "ACCEPTED" | "DECLINED") => {
    if (!selectedQuote) return;
    if (!isOnline || selectedQuote.id.startsWith("local_")) {
      Alert.alert("Sync Required", "Connect online and sync first to update quote status.");
      return;
    }
    setBusyQuote(true);
    try {
      const res = await apiFetch(`/api/quotes/${selectedQuote.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        Alert.alert("Status Error", res.error || "Could not update quote status.");
        return;
      }
      setSelectedQuote({ ...selectedQuote, status: nextStatus });
      await triggerSync().catch(() => {});
    } finally {
      setBusyQuote(false);
    }
  };

  const handleEmailQuote = async () => {
    if (!selectedQuote) return;
    if (!isOnline || selectedQuote.id.startsWith("local_")) {
      Alert.alert("Sync Required", "Connect online and sync first to email this quote.");
      return;
    }
    if (!selectedQuote.client_email) {
      Alert.alert("Missing Client Email", "This quote has no client email address.");
      return;
    }
    setBusyQuote(true);
    try {
      const pdfUrl = getDocumentUrl("quotes", selectedQuote.id);
      const res = await apiFetch("/api/email/send", {
        method: "POST",
        body: JSON.stringify({
          to: selectedQuote.client_email,
          subject: `Quotation ${selectedQuote.quote_number} — ${selectedQuote.currency} ${Number(
            selectedQuote.amount || 0
          ).toLocaleString()}`,
          text: `Hi ${selectedQuote.client_name},\n\nPlease review your quotation (${selectedQuote.quote_number}) for ${selectedQuote.currency} ${Number(
            selectedQuote.amount || 0
          ).toLocaleString()}.\n\nView or download PDF:\n${pdfUrl}\n\nThank you!`,
          documentType: "quote",
          documentId: selectedQuote.id,
        }),
      });
      if (!res.ok) {
        Alert.alert("Email Failed", res.error || "Could not send quote email.");
        return;
      }
      await apiFetch(`/api/quotes/${selectedQuote.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "SENT" }),
      }).catch(() => {});
      await triggerSync().catch(() => {});
      Alert.alert("Quote Emailed", `Sent to ${selectedQuote.client_email}.`);
    } finally {
      setBusyQuote(false);
    }
  };

  const handleDeleteQuote = () => {
    if (!selectedQuote) return;
    Alert.alert(
      `Delete ${selectedQuote.quote_number}?`,
      "This permanently removes this quotation.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            if (!selectedQuote.id.startsWith("local_")) {
              if (!isOnline) {
                Alert.alert("Offline", "Reconnect to delete synced quotes.");
                return;
              }
              setBusyQuote(true);
              const res = await apiFetch(`/api/quotes/${selectedQuote.id}`, {
                method: "DELETE",
              });
              setBusyQuote(false);
              if (!res.ok) {
                Alert.alert("Delete Failed", res.error || "Could not delete quote.");
                return;
              }
            }
            await deleteLocalRecord("quotes", selectedQuote.id);
            setSelectedQuote(null);
            await refreshLocalCounters();
          },
        },
      ]
    );
  };

  // --- Expense Delete ---
  const handleDeleteExpense = (exp: LocalExpense) => {
    Alert.alert(
      `Delete expense "${exp.vendor}"?`,
      `${exp.currency} ${Number(exp.amount || 0).toLocaleString()} will be permanently removed.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            if (!exp.id.startsWith("local_")) {
              if (!isOnline) {
                Alert.alert("Offline", "Reconnect to delete synced expenses.");
                return;
              }
              const res = await apiFetch(`/api/expenses/${exp.id}`, { method: "DELETE" });
              if (!res.ok) {
                Alert.alert("Delete Failed", res.error || "Could not delete expense.");
                return;
              }
            }
            await deleteLocalRecord("expenses", exp.id);
            await refreshLocalCounters();
          },
        },
      ]
    );
  };

  // --- Contract Handlers ---
  const openContractSheet = (contract: RemoteContract) => {
    setSelectedContract(contract);
    setCtrEditTitle(contract.title || "");
    setCtrEditValue(contract.value || "");
    setCtrEditContent(contract.content || "");
  };

  const handleSaveContract = async () => {
    if (!selectedContract) return;
    setBusyContract(true);
    try {
      const res = await apiFetch(`/api/contracts/${selectedContract.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: ctrEditTitle.trim() || selectedContract.title,
          value: ctrEditValue.trim() || selectedContract.value,
          content: ctrEditContent.trim(),
        }),
      });
      if (!res.ok) {
        Alert.alert("Save Failed", res.error || "Could not update contract.");
        return;
      }
      setSelectedContract(null);
      await loadContracts();
      Alert.alert("Contract Saved", "Updated contract document and SHA-256 hash.");
    } finally {
      setBusyContract(false);
    }
  };

  const handleDeleteContract = () => {
    if (!selectedContract) return;
    Alert.alert(
      `Delete "${selectedContract.title}"?`,
      "This permanently removes the contract and disables its e-signature link.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setBusyContract(true);
            const res = await apiFetch(`/api/contracts/${selectedContract.id}`, {
              method: "DELETE",
            });
            setBusyContract(false);
            if (!res.ok) {
              Alert.alert("Delete Failed", res.error || "Could not delete contract.");
              return;
            }
            setSelectedContract(null);
            await loadContracts();
          },
        },
      ]
    );
  };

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

  const handleDownloadPdf = async (
    kind: "invoices" | "quotes",
    id: string,
    title: string
  ) => {
    setDownloadingPdf(true);
    try {
      await downloadRemotePdf(kind, id, title);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const statusColor = (status: string) => {
    const s = status.toUpperCase();
    if (s === "PAID" || s === "ACCEPTED" || s === "SIGNED" || s === "CONVERTED")
      return GlassColors.success;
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
          {activeTab !== "contracts" &&
          !(activeTab === "expenses" && expenseSection !== "spend") ? (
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
          renderItem={({ item }) => {
            const total = Number(item.amount || 0);
            const paid = Number(item.amount_paid || 0);
            const balance = Math.max(0, total - paid);
            const hasPartial = paid > 0 && balance > 0;
            return (
              <Pressable
                onPress={() => openInvoiceSheet(item)}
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
                      {hasPartial
                        ? ` · Bal ${item.currency} ${balance.toLocaleString()}`
                        : " · View / PDF / Edit"}
                    </Text>
                  </View>
                  <Text style={styles.amount}>
                    {item.currency} {total.toLocaleString()}
                  </Text>
                </GlassCard>
              </Pressable>
            );
          }}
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
            <Pressable
              onPress={() => openQuoteSheet(item)}
              style={({ pressed }) => [pressed && { opacity: 0.85 }]}
            >
              <GlassCard radius={20} interactive style={styles.card}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {item.client_name}
                  </Text>
                  <Text style={styles.cardSub} numberOfLines={1}>
                    {item.quote_number} ·{" "}
                    <Text style={{ color: statusColor(item.status), fontWeight: "700" }}>
                      {item.status}
                    </Text>
                    {" · View / PDF / Edit"}
                  </Text>
                </View>
                <Text style={styles.amount}>
                  {item.currency} {Number(item.amount || 0).toLocaleString()}
                </Text>
              </GlassCard>
            </Pressable>
          )}
        />
      ) : activeTab === "expenses" ? (
        <View style={{ flex: 1 }}>
          {/* Secondary Switcher: Spend | Targets & Tax | Payroll */}
          <View style={styles.subSegmentWrap}>
            {(
              [
                { id: "spend", label: "Spend", Icon: PieChart },
                { id: "targets", label: "Targets & Tax", Icon: Target },
                { id: "payroll", label: "Payroll", Icon: Lock },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = expenseSection === id;
              return (
                <Pressable
                  key={id}
                  onPress={() => setExpenseSection(id)}
                  style={[styles.subSegmentPill, active && styles.subSegmentPillActive]}
                >
                  <Icon
                    size={12}
                    color={active ? GlassColors.accent : GlassColors.textSecondary}
                  />
                  <Text
                    style={[styles.subSegmentText, active && styles.subSegmentTextActive]}
                    numberOfLines={1}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {expenseSection === "spend" ? (
            <FlatList
              data={filteredExpenses}
              keyExtractor={(item) => item.id}
              contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
              showsVerticalScrollIndicator={false}
              ListHeaderComponent={
                <SpendBreakdownCard
                  expenses={expenses}
                  categories={expenseCategories}
                  hiddenCount={hiddenCategoryCount}
                  baseCurrency={currency}
                  selectedCategoryId={selectedExpenseCategory}
                  onSelectCategory={setSelectedExpenseCategory}
                  onAddCategory={addExpenseCategory}
                  onDeleteCategory={deleteExpenseCategory}
                  onRestoreDefaults={restoreDefaultCategories}
                />
              }
              ListEmptyComponent={
                <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
                  <Text style={styles.emptyText}>
                    {selectedExpenseCategory
                      ? `No expenses logged under ${formatCategoryLabel(selectedExpenseCategory)} yet.`
                      : "No expenses logged yet. Tap New to log an expense."}
                  </Text>
                </GlassCard>
              }
              renderItem={({ item }) => (
                <GlassCard radius={20} style={styles.card}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {item.vendor}
                    </Text>
                    <Text style={styles.cardSub} numberOfLines={1}>
                      {formatCategoryLabel(item.category || "operations")} · {item.date || "Recent"}
                    </Text>
                  </View>
                  <Text style={[styles.amount, { color: GlassColors.danger }]}>
                    -{formatMoney(Number(item.amount || 0), item.currency)}
                  </Text>
                  <Pressable
                    onPress={() => handleDeleteExpense(item)}
                    hitSlop={10}
                    style={styles.trashIconBtn}
                  >
                    <Trash2 size={15} color={GlassColors.danger} />
                  </Pressable>
                </GlassCard>
              )}
            />
          ) : expenseSection === "targets" ? (
            <ScrollView
              contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
              showsVerticalScrollIndicator={false}
            >
              <AnnualTargetPanel
                invoices={metricInvoices}
                receipts={metricReceipts}
                expenses={expenses}
                baseCurrency={currency}
                isOnline={isOnline}
              />
            </ScrollView>
          ) : (
            <ScrollView
              contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
              showsVerticalScrollIndicator={false}
            >
              <EmployeePayrollVault
                baseCurrency={currency}
                isOnline={isOnline}
                userId={user?.id}
                onLogPayrollExpense={async (payrollAmount, employeeCount, payrollCurrency, note) => {
                  await enqueueOfflineExpenseCreate({
                    vendor: `Monthly Employee Payroll (${employeeCount} staff)`,
                    category: "payroll",
                    amount: payrollAmount,
                    currency: payrollCurrency,
                    notes: note,
                  });
                  await refreshLocalCounters();
                  if (isOnline) {
                    await triggerSync().catch(() => {});
                  }
                }}
              />
            </ScrollView>
          )}
        </View>
      ) : !isOnline ? (
        <GlassCard variant="warning" style={styles.offlineBox}>
          <WifiOff size={22} color={GlassColors.warning} />
          <Text style={styles.offlineTitle}>Internet Required for Contracts</Text>
          <Text style={styles.offlineText}>
            Contracts &amp; client e-signature links sync live from doneasap.app. Reconnect to view,
            edit, or download PDFs.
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
            <Pressable
              onPress={() => openContractSheet(item)}
              style={({ pressed }) => [pressed && { opacity: 0.85 }]}
            >
              <GlassCard radius={20} interactive style={styles.contractCard}>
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
                <View style={styles.contractActionRow}>
                  <Text style={styles.tapDocHint}>Tap to View, Edit or Download PDF</Text>
                  {item.signing_token ? (
                    <Pressable
                      onPress={() => handleShareContractLink(item)}
                      style={styles.miniSharePill}
                    >
                      <Share2 size={11} color={GlassColors.accent} />
                      <Text style={styles.miniShareText}>E-Sign Link</Text>
                    </Pressable>
                  ) : null}
                </View>
              </GlassCard>
            </Pressable>
          )}
        />
      )}

      {/* Create New Modal */}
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
              {activeTab !== "expenses" && clients.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.clientChipsRow}
                >
                  {clients.slice(0, 12).map((c) => (
                    <Pressable
                      key={c.id}
                      onPress={() => {
                        setPartyName(c.name);
                        if (c.email) setEmail(c.email);
                      }}
                      style={[
                        styles.clientChip,
                        partyName === c.name && styles.clientChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.clientChipText,
                          partyName === c.name && styles.clientChipTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {c.name}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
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
                <View style={{ gap: 8 }}>
                  <View style={styles.catPickerHeader}>
                    <Text style={styles.sectionLabel}>EXPENSE CATEGORY</Text>
                    <Pressable
                      onPress={() => setShowInlineCategoryAdd((v) => !v)}
                      hitSlop={8}
                    >
                      <Text style={styles.inlineAddCatLink}>
                        {showInlineCategoryAdd ? "Cancel" : "+ New Category"}
                      </Text>
                    </Pressable>
                  </View>

                  {showInlineCategoryAdd ? (
                    <View style={styles.inlineCatAddRow}>
                      <GlassInput
                        value={inlineCategoryDraft}
                        onChangeText={setInlineCategoryDraft}
                        placeholder="Category name (e.g. Fuel)"
                        style={{ flex: 1, paddingVertical: 10 }}
                      />
                      <GlassButton
                        onPress={async () => {
                          const created = await addExpenseCategory(inlineCategoryDraft);
                          if (created) {
                            setCategory(created.id);
                            setInlineCategoryDraft("");
                            setShowInlineCategoryAdd(false);
                          }
                        }}
                        style={{ paddingVertical: 10, paddingHorizontal: 14 }}
                      >
                        <Text style={styles.saveBtnText}>Add</Text>
                      </GlassButton>
                    </View>
                  ) : null}

                  <View style={styles.statusChipsWrap}>
                    {expenseCategories.map((cat) => {
                      const active = activeCategoryId === cat.id;
                      return (
                        <Pressable
                          key={cat.id}
                          onPress={() => setCategory(cat.id)}
                          style={[
                            styles.clientChip,
                            active && styles.clientChipActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.clientChipText,
                              active && styles.clientChipTextActive,
                            ]}
                          >
                            {cat.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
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
              <GlassButton onPress={handleSaveNew} style={{ marginTop: 4 }}>
                <Text style={styles.saveBtnText}>Save &amp; Sync</Text>
              </GlassButton>
            </ScrollView>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>

      {/* Invoice View, Download PDF, Edit, Payment & Delete Modal */}
      <Modal
        visible={Boolean(selectedInvoice)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!busyInvoice) setSelectedInvoice(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {selectedInvoice?.invoice_number || "Invoice"}
              </Text>
              <GlassPill
                onPress={() => !busyInvoice && setSelectedInvoice(null)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            {selectedInvoice ? (
              <ScrollView
                style={{ maxHeight: 520 }}
                contentContainerStyle={{ gap: 10, paddingBottom: 8 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {/* View & Download PDF Row */}
                <GlassGroup spacing={8} style={styles.actionRow}>
                  <View style={{ flex: 1 }}>
                    <GlassButton
                      variant="secondary"
                      onPress={() => viewRemoteDocument("invoices", selectedInvoice.id)}
                      style={{ paddingVertical: 11 }}
                    >
                      <Eye size={14} color={GlassColors.accent} />
                      <Text style={styles.shareBtnText}>View Doc</Text>
                    </GlassButton>
                  </View>
                  <View style={{ flex: 1 }}>
                    <GlassButton
                      variant="secondary"
                      disabled={downloadingPdf}
                      onPress={() =>
                        handleDownloadPdf(
                          "invoices",
                          selectedInvoice.id,
                          `${selectedInvoice.invoice_number}.pdf`
                        )
                      }
                      style={{ paddingVertical: 11 }}
                    >
                      {downloadingPdf ? (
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

                {/* Balance Summary */}
                <GlassCard variant="clear" radius={14} style={styles.balanceCard}>
                  <View style={styles.balanceRow}>
                    <Text style={styles.balanceMeta}>
                      Total: {selectedInvoice.currency}{" "}
                      {Number(selectedInvoice.amount || 0).toLocaleString()}
                    </Text>
                    <Text style={styles.balancePaid}>
                      Paid: {selectedInvoice.currency}{" "}
                      {Number(selectedInvoice.amount_paid || 0).toLocaleString()}
                    </Text>
                  </View>
                  <Text style={styles.balanceDue}>
                    Balance Due: {selectedInvoice.currency}{" "}
                    {Math.max(
                      0,
                      Number(selectedInvoice.amount || 0) - Number(selectedInvoice.amount_paid || 0)
                    ).toLocaleString()}
                  </Text>
                </GlassCard>

                {/* Edit Details */}
                <Text style={styles.sectionLabel}>EDIT INVOICE DETAILS</Text>
                <GlassInput
                  value={invEditClient}
                  onChangeText={setInvEditClient}
                  placeholder="Client Name"
                />
                <GlassInput
                  value={invEditEmail}
                  onChangeText={setInvEditEmail}
                  placeholder="Client Email (for payment reminders)"
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
                <GlassInput
                  value={invEditAmount}
                  onChangeText={setInvEditAmount}
                  placeholder={`Amount (${selectedInvoice.currency})`}
                  keyboardType="decimal-pad"
                />
                <GlassInput
                  value={invEditNotes}
                  onChangeText={setInvEditNotes}
                  placeholder="Notes / Description"
                  multiline
                  style={{ minHeight: 60, textAlignVertical: "top" }}
                />
                <GlassButton
                  variant="secondary"
                  onPress={handleUpdateInvoice}
                  disabled={busyInvoice}
                >
                  <Save size={14} color={GlassColors.text} />
                  <Text style={styles.secondaryBtnText}>Save Edits</Text>
                </GlassButton>

                {selectedInvoice.status.toUpperCase() !== "PAID" ? (
                  <GlassButton
                    variant="secondary"
                    onPress={handleSendInvoiceReminder}
                    disabled={busyInvoice}
                  >
                    <Bell size={14} color={GlassColors.accent} />
                    <Text style={styles.shareBtnText}>Send Payment Reminder Email</Text>
                  </GlassButton>
                ) : null}

                {/* Payment Recording */}
                {selectedInvoice.status.toUpperCase() !== "PAID" ? (
                  <>
                    <Text style={styles.sectionLabel}>RECORD PAYMENT</Text>
                    <GlassInput
                      value={paymentAmount}
                      onChangeText={setPaymentAmount}
                      placeholder={`Partial payment (${selectedInvoice.currency})`}
                      keyboardType="decimal-pad"
                    />
                    <GlassInput
                      value={paymentMethod}
                      onChangeText={setPaymentMethod}
                      placeholder="Method (Mobile Money, Bank, Cash)"
                    />
                    <GlassGroup spacing={8} style={styles.actionRow}>
                      <View style={{ flex: 1 }}>
                        <GlassButton
                          variant="secondary"
                          onPress={() => handleRecordPayment(false)}
                          disabled={busyInvoice}
                          style={{ paddingVertical: 11 }}
                        >
                          <Text style={styles.secondaryBtnText}>Partial Pay</Text>
                        </GlassButton>
                      </View>
                      <View style={{ flex: 1 }}>
                        <GlassButton
                          variant="success"
                          onPress={() => handleRecordPayment(true)}
                          disabled={busyInvoice}
                          style={{ paddingVertical: 11 }}
                        >
                          <CheckCircle2 size={14} color={GlassColors.success} />
                          <Text style={styles.paidBtnText}>Mark Paid</Text>
                        </GlassButton>
                      </View>
                    </GlassGroup>
                  </>
                ) : null}

                <GlassButton
                  variant="danger"
                  onPress={handleDeleteInvoice}
                  disabled={busyInvoice}
                >
                  <Trash2 size={14} color={GlassColors.danger} />
                  <Text style={styles.dangerBtnText}>Delete Invoice</Text>
                </GlassButton>
              </ScrollView>
            ) : null}
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>

      {/* Quote View, Download PDF, Edit, Convert & Delete Modal */}
      <Modal
        visible={Boolean(selectedQuote)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!busyQuote) setSelectedQuote(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {selectedQuote?.quote_number || "Quotation"}
              </Text>
              <GlassPill
                onPress={() => !busyQuote && setSelectedQuote(null)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            {selectedQuote ? (
              <ScrollView
                style={{ maxHeight: 500 }}
                contentContainerStyle={{ gap: 10, paddingBottom: 8 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <GlassGroup spacing={8} style={styles.actionRow}>
                  <View style={{ flex: 1 }}>
                    <GlassButton
                      variant="secondary"
                      onPress={() => viewRemoteDocument("quotes", selectedQuote.id)}
                      style={{ paddingVertical: 11 }}
                    >
                      <Eye size={14} color={GlassColors.accent} />
                      <Text style={styles.shareBtnText}>View Doc</Text>
                    </GlassButton>
                  </View>
                  <View style={{ flex: 1 }}>
                    <GlassButton
                      variant="secondary"
                      disabled={downloadingPdf}
                      onPress={() =>
                        handleDownloadPdf(
                          "quotes",
                          selectedQuote.id,
                          `${selectedQuote.quote_number}.pdf`
                        )
                      }
                      style={{ paddingVertical: 11 }}
                    >
                      {downloadingPdf ? (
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

                <Text style={styles.sectionLabel}>QUOTE STATUS</Text>
                <View style={styles.statusChipsWrap}>
                  {(["DRAFT", "SENT", "ACCEPTED", "DECLINED"] as const).map((st) => {
                    const active = selectedQuote.status.toUpperCase() === st;
                    return (
                      <Pressable
                        key={st}
                        onPress={() => handleUpdateQuoteStatus(st)}
                        disabled={busyQuote}
                        style={[styles.clientChip, active && styles.clientChipActive]}
                      >
                        <Text
                          style={[
                            styles.clientChipText,
                            active && styles.clientChipTextActive,
                          ]}
                        >
                          {st}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <GlassButton
                  variant="secondary"
                  onPress={handleEmailQuote}
                  disabled={busyQuote}
                >
                  <Mail size={14} color={GlassColors.accent} />
                  <Text style={styles.shareBtnText}>Email Quote to Client</Text>
                </GlassButton>

                <Text style={styles.sectionLabel}>EDIT QUOTATION</Text>
                <GlassInput
                  value={qtEditClient}
                  onChangeText={setQtEditClient}
                  placeholder="Client Name"
                />
                <GlassInput
                  value={qtEditAmount}
                  onChangeText={setQtEditAmount}
                  placeholder={`Amount (${selectedQuote.currency})`}
                  keyboardType="decimal-pad"
                />
                <GlassInput
                  value={qtEditNotes}
                  onChangeText={setQtEditNotes}
                  placeholder="Notes / Description"
                  multiline
                  style={{ minHeight: 60, textAlignVertical: "top" }}
                />

                <GlassButton
                  variant="secondary"
                  onPress={handleUpdateQuote}
                  disabled={busyQuote}
                >
                  <Save size={14} color={GlassColors.text} />
                  <Text style={styles.secondaryBtnText}>Save Edits</Text>
                </GlassButton>

                {selectedQuote.status.toUpperCase() !== "CONVERTED" ? (
                  <GlassButton onPress={handleConvertQuoteToInvoice} disabled={busyQuote}>
                    <ArrowRightLeft size={14} color={GlassColors.accentDark} />
                    <Text style={styles.saveBtnText}>Convert to Invoice</Text>
                  </GlassButton>
                ) : null}

                <GlassButton
                  variant="danger"
                  onPress={handleDeleteQuote}
                  disabled={busyQuote}
                >
                  <Trash2 size={14} color={GlassColors.danger} />
                  <Text style={styles.dangerBtnText}>Delete Quote</Text>
                </GlassButton>
              </ScrollView>
            ) : null}
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>

      {/* Contract View, Edit, Download PDF & Delete Modal */}
      <Modal
        visible={Boolean(selectedContract)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!busyContract) setSelectedContract(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {selectedContract?.title || "Contract"}
              </Text>
              <GlassPill
                onPress={() => !busyContract && setSelectedContract(null)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            {selectedContract ? (
              <ScrollView
                style={{ maxHeight: 520 }}
                contentContainerStyle={{ gap: 10, paddingBottom: 8 }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <GlassGroup spacing={8} style={styles.actionRow}>
                  <View style={{ flex: 1 }}>
                    <GlassButton
                      variant="secondary"
                      onPress={() =>
                        downloadContractPdf({
                          title: ctrEditTitle || selectedContract.title,
                          client: selectedContract.client,
                          type: selectedContract.type,
                          value: ctrEditValue || selectedContract.value,
                          status: selectedContract.status,
                          content: ctrEditContent,
                        })
                      }
                      style={{ paddingVertical: 11 }}
                    >
                      <Download size={14} color={GlassColors.accent} />
                      <Text style={styles.shareBtnText}>Download PDF</Text>
                    </GlassButton>
                  </View>
                  {selectedContract.signing_token ? (
                    <View style={{ flex: 1 }}>
                      <GlassButton
                        variant="secondary"
                        onPress={() => handleShareContractLink(selectedContract)}
                        style={{ paddingVertical: 11 }}
                      >
                        <Share2 size={14} color={GlassColors.accent} />
                        <Text style={styles.shareBtnText}>E-Sign Link</Text>
                      </GlassButton>
                    </View>
                  ) : null}
                </GlassGroup>

                <Text style={styles.sectionLabel}>CONTRACT TITLE &amp; VALUE</Text>
                <GlassInput
                  value={ctrEditTitle}
                  onChangeText={setCtrEditTitle}
                  placeholder="Contract Title"
                />
                <GlassInput
                  value={ctrEditValue}
                  onChangeText={setCtrEditValue}
                  placeholder="Contract Value (e.g. $4,500)"
                />
                <Text style={styles.sectionLabel}>FULL DOCUMENT TEXT</Text>
                <GlassInput
                  value={ctrEditContent}
                  onChangeText={setCtrEditContent}
                  placeholder="Contract terms and scope of work..."
                  multiline
                  style={{ minHeight: 170, textAlignVertical: "top" }}
                />

                <GlassButton onPress={handleSaveContract} disabled={busyContract}>
                  {busyContract ? (
                    <ActivityIndicator color={GlassColors.accentDark} />
                  ) : (
                    <>
                      <Save size={14} color={GlassColors.accentDark} />
                      <Text style={styles.saveBtnText}>Save Contract Edits</Text>
                    </>
                  )}
                </GlassButton>

                <GlassButton
                  variant="danger"
                  onPress={handleDeleteContract}
                  disabled={busyContract}
                >
                  <Trash2 size={14} color={GlassColors.danger} />
                  <Text style={styles.dangerBtnText}>Delete Contract</Text>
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
    gap: 10,
    padding: 15,
    marginBottom: 9,
  },
  cardTitle: { color: GlassColors.text, fontSize: 14.5, fontWeight: "700" },
  cardSub: { color: GlassColors.textSecondary, fontSize: 11.5, marginTop: 3 },
  amount: { color: GlassColors.accent, fontSize: 14.5, fontWeight: "800", flexShrink: 0 },
  trashIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: "rgba(248, 113, 113, 0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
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
  sectionLabel: {
    color: GlassColors.textMuted,
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.9,
    marginTop: 4,
  },
  actionRow: { flexDirection: "row", gap: 8 },
  saveBtnText: { color: GlassColors.accentDark, fontSize: 14.5, fontWeight: "800" },
  contractCard: { padding: 15, marginBottom: 10, gap: 8 },
  contractTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  contractActionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  tapDocHint: { color: GlassColors.textMuted, fontSize: 11.5, fontWeight: "600" },
  miniSharePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(250, 204, 21, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.3)",
  },
  miniShareText: { color: GlassColors.accent, fontSize: 11, fontWeight: "700" },
  shareBtnText: { color: GlassColors.accent, fontSize: 12.5, fontWeight: "800" },
  secondaryBtnText: { color: GlassColors.text, fontSize: 13.5, fontWeight: "700" },
  paidBtnText: { color: GlassColors.success, fontSize: 13.5, fontWeight: "800" },
  dangerBtnText: { color: GlassColors.danger, fontSize: 13.5, fontWeight: "700" },
  offlineBox: {
    marginHorizontal: 16,
    padding: 22,
    alignItems: "center",
    gap: 8,
  },
  offlineTitle: { color: GlassColors.warning, fontSize: 15, fontWeight: "800" },
  offlineText: { color: GlassColors.textSecondary, fontSize: 12.5, textAlign: "center", lineHeight: 18 },
  clientChipsRow: { gap: 6, paddingVertical: 2 },
  statusChipsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  clientChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  clientChipActive: { backgroundColor: GlassColors.accent, borderColor: GlassColors.accent },
  clientChipText: { color: GlassColors.textSecondary, fontSize: 11, fontWeight: "700" },
  clientChipTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  balanceCard: { padding: 12, gap: 4 },
  balanceRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  balanceMeta: { color: GlassColors.textSecondary, fontSize: 12, fontWeight: "600" },
  balancePaid: { color: GlassColors.success, fontSize: 12, fontWeight: "700" },
  balanceDue: { color: GlassColors.accent, fontSize: 13.5, fontWeight: "800" },
  subSegmentWrap: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  subSegmentPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.11)",
  },
  subSegmentPillActive: {
    backgroundColor: "rgba(250, 204, 21, 0.14)",
    borderColor: "rgba(250, 204, 21, 0.4)",
  },
  subSegmentText: {
    color: GlassColors.textSecondary,
    fontSize: 11.5,
    fontWeight: "700",
  },
  subSegmentTextActive: {
    color: GlassColors.accent,
    fontWeight: "800",
  },
  catPickerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  inlineAddCatLink: {
    color: GlassColors.accent,
    fontSize: 11.5,
    fontWeight: "700",
  },
  inlineCatAddRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
});
