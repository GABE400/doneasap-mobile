import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  Plus,
  Mail,
  Phone,
  X,
  Pencil,
  Trash2,
  MessageCircle,
  Globe2,
  User,
  Eye,
  FileText,
} from "lucide-react-native";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { deleteLocalRecord, listLocalClients, type LocalClient } from "@/lib/db";
import { enqueueOfflineClientCreate } from "@/lib/sync";
import { viewRemoteDocument } from "@/lib/documents";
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

const TIERS = ["Standard", "VIP", "Enterprise"] as const;

interface ClientDossier {
  financials?: {
    totalInvoiced: number;
    totalPaid: number;
    unpaidBalance: number;
    paymentStatus: string;
  };
  invoices?: Array<{ id: string; invoice_number: string; amount: number; currency: string; status: string }>;
  quotes?: Array<{ id: string; quote_number: string; amount: number; currency: string; status: string }>;
  receipts?: Array<{ id: string; receipt_number: string; amount: number; currency: string }>;
}

export default function ClientsScreen() {
  const bottomPad = useLiquidTabBottomPadding();
  const { user, isOnline, syncVersion, triggerSync, refreshLocalCounters } = useAuth();
  const [clients, setClients] = useState<LocalClient[]>([]);
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<"dossier" | "edit">("dossier");
  const [editingClient, setEditingClient] = useState<LocalClient | null>(null);
  const [dossier, setDossier] = useState<ClientDossier | null>(null);
  const [loadingDossier, setLoadingDossier] = useState(false);

  // Full CRM form fields
  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("");
  const [tier, setTier] = useState<string>("Standard");
  const [notes, setNotes] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    listLocalClients().then(setClients).catch(() => {});
  }, [syncVersion]);

  const filtered = clients.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      (c.email || "").toLowerCase().includes(search.toLowerCase()) ||
      (c.contact_name || "").toLowerCase().includes(search.toLowerCase())
  );

  const openNewClient = () => {
    setEditingClient(null);
    setDossier(null);
    setSheetTab("edit");
    setName("");
    setContactName("");
    setEmail("");
    setPhone("");
    setCountry("");
    setTier("Standard");
    setNotes("");
    setModalOpen(true);
  };

  const openClientDossier = async (client: LocalClient) => {
    setEditingClient(client);
    setSheetTab("dossier");
    setName(client.name || "");
    setContactName(client.contact_name || "");
    setEmail(client.email || "");
    setPhone(client.phone || "");
    setCountry(client.country || "");
    setTier(client.tier || "Standard");
    setNotes(client.notes || "");
    setDossier(null);
    setModalOpen(true);

    if (isOnline && !client.id.startsWith("local_")) {
      setLoadingDossier(true);
      try {
        const res = await apiFetch<ClientDossier>(`/api/clients/${client.id}`);
        if (res.ok && res.data) {
          setDossier(res.data);
        }
      } finally {
        setLoadingDossier(false);
      }
    }
  };

  const handleCall = (rawPhone?: string | null) => {
    if (!rawPhone) return;
    const cleaned = rawPhone.replace(/[^\d+]/g, "");
    Linking.openURL(`tel:${cleaned}`).catch(() => {
      Alert.alert("Unable to Call", `Phone: ${rawPhone}`);
    });
  };

  const handleWhatsApp = (rawPhone?: string | null) => {
    if (!rawPhone) return;
    const digits = rawPhone.replace(/\D/g, "");
    Linking.openURL(`https://wa.me/${digits}`).catch(() => {
      Alert.alert("WhatsApp Unavailable", `Phone: ${rawPhone}`);
    });
  };

  const handleEmail = (rawEmail?: string | null) => {
    if (!rawEmail) return;
    Linking.openURL(`mailto:${rawEmail.trim()}`).catch(() => {
      Alert.alert("Mail App Unavailable", `Email: ${rawEmail}`);
    });
  };

  const handleSaveClient = async () => {
    if (!name.trim()) {
      Alert.alert("Required", "Please enter a client or company name.");
      return;
    }

    if (!editingClient) {
      await enqueueOfflineClientCreate({
        name: name.trim(),
        contactName: contactName.trim() || undefined,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        country: country.trim() || undefined,
        notes: notes.trim() || undefined,
        currency: user?.baseCurrency || "USD",
      });
      setModalOpen(false);
      await refreshLocalCounters();
      if (isOnline) triggerSync().catch(() => {});
      return;
    }

    if (!isOnline || editingClient.id.startsWith("local_")) {
      Alert.alert("Sync Required", "Connect online and sync first before editing this client.");
      return;
    }

    setSavingEdit(true);
    try {
      const res = await apiFetch(`/api/clients/${editingClient.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim(),
          contactName: contactName.trim() || null,
          email: email.trim() || null,
          phone: phone.trim() || null,
          country: country.trim() || null,
          tier: tier || "Standard",
          notes: notes.trim() || null,
        }),
      });
      if (!res.ok) {
        Alert.alert("Update Failed", res.error || "Could not update client.");
        return;
      }
      setModalOpen(false);
      setEditingClient(null);
      await triggerSync().catch(() => {});
      Alert.alert("Client Updated", "CRM details saved and synced.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteClient = () => {
    if (!editingClient) return;
    Alert.alert(
      `Delete ${editingClient.name}?`,
      "This permanently removes the client from your workspace.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            if (!editingClient.id.startsWith("local_")) {
              if (!isOnline) {
                Alert.alert("Offline", "Reconnect to delete synced clients.");
                return;
              }
              setSavingEdit(true);
              const res = await apiFetch(`/api/clients/${editingClient.id}`, {
                method: "DELETE",
              });
              setSavingEdit(false);
              if (!res.ok) {
                Alert.alert("Delete Failed", res.error || "Could not delete client.");
                return;
              }
            }
            await deleteLocalRecord("clients", editingClient.id);
            setModalOpen(false);
            setEditingClient(null);
            await refreshLocalCounters();
          },
        },
      ]
    );
  };

  const currency = editingClient?.currency || user?.baseCurrency || "USD";

  return (
    <LiquidScreen edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerTextWrap}>
            <Text style={styles.title} numberOfLines={1}>
              CRM Clients
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              360° Dossiers · Offline-ready · Auto-syncs
            </Text>
          </View>
          <GlassPill variant="accent" onPress={openNewClient} style={styles.addPill}>
            <Plus size={15} color={GlassColors.accent} />
            <Text style={styles.addBtnText}>Add</Text>
          </GlassPill>
        </View>
        <GlassInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search client, contact, or email..."
          style={styles.search}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: bottomPad }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No clients found. Tap Add to create one offline or Sync Now on Dashboard.
            </Text>
          </GlassCard>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => openClientDossier(item)}
            style={({ pressed }) => [pressed && { opacity: 0.85 }]}
          >
            <GlassCard radius={20} interactive style={styles.card}>
              <View style={styles.cardTopRow}>
                <Text style={styles.cardName} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.tier && item.tier !== "Standard" ? (
                  <View style={styles.tierBadge}>
                    <Text style={styles.tierBadgeText}>{item.tier.toUpperCase()}</Text>
                  </View>
                ) : null}
              </View>
              {item.contact_name ? (
                <View style={styles.metaRow}>
                  <User size={12} color={GlassColors.textSecondary} />
                  <Text style={styles.metaText} numberOfLines={1}>
                    {item.contact_name}
                  </Text>
                </View>
              ) : null}
              {item.email ? (
                <View style={styles.metaRow}>
                  <Mail size={12} color={GlassColors.textSecondary} />
                  <Text style={styles.metaText} numberOfLines={1}>
                    {item.email}
                  </Text>
                </View>
              ) : null}
              {item.phone ? (
                <View style={styles.metaRow}>
                  <Phone size={12} color={GlassColors.textSecondary} />
                  <Text style={styles.metaText} numberOfLines={1}>
                    {item.phone}
                  </Text>
                </View>
              ) : null}
            </GlassCard>
          </Pressable>
        )}
      />

      {/* Client 360° Dossier & Add/Edit Modal */}
      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setModalOpen(false);
          setEditingClient(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {editingClient ? editingClient.name : "New Client (Offline-Ready)"}
              </Text>
              <GlassPill
                onPress={() => {
                  setModalOpen(false);
                  setEditingClient(null);
                }}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            {editingClient ? (
              <GlassCard radius={999} style={styles.segmentRow}>
                <Pressable
                  onPress={() => setSheetTab("dossier")}
                  style={[styles.segmentBtn, sheetTab === "dossier" && styles.segmentBtnActive]}
                >
                  <FileText
                    size={12}
                    color={sheetTab === "dossier" ? GlassColors.accentDark : GlassColors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      sheetTab === "dossier" && styles.segmentTextActive,
                    ]}
                  >
                    360° Dossier
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setSheetTab("edit")}
                  style={[styles.segmentBtn, sheetTab === "edit" && styles.segmentBtnActive]}
                >
                  <Pencil
                    size={12}
                    color={sheetTab === "edit" ? GlassColors.accentDark : GlassColors.textSecondary}
                  />
                  <Text
                    style={[styles.segmentText, sheetTab === "edit" && styles.segmentTextActive]}
                  >
                    Edit &amp; Delete
                  </Text>
                </Pressable>
              </GlassCard>
            ) : null}

            <ScrollView
              style={{ maxHeight: 500 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 11, paddingBottom: 8 }}
            >
              {editingClient && sheetTab === "dossier" ? (
                <>
                  {/* 1-Tap Contact Actions */}
                  <GlassGroup spacing={8} style={styles.contactActionRow}>
                    <View style={{ flex: 1 }}>
                      <GlassButton
                        variant="secondary"
                        disabled={!editingClient.phone}
                        onPress={() => handleCall(editingClient.phone)}
                        style={{ paddingVertical: 10 }}
                      >
                        <Phone size={14} color={GlassColors.success} />
                        <Text style={styles.actionText}>Call</Text>
                      </GlassButton>
                    </View>
                    <View style={{ flex: 1 }}>
                      <GlassButton
                        variant="secondary"
                        disabled={!editingClient.phone}
                        onPress={() => handleWhatsApp(editingClient.phone)}
                        style={{ paddingVertical: 10 }}
                      >
                        <MessageCircle size={14} color={GlassColors.success} />
                        <Text style={styles.actionText}>WhatsApp</Text>
                      </GlassButton>
                    </View>
                    <View style={{ flex: 1 }}>
                      <GlassButton
                        variant="secondary"
                        disabled={!editingClient.email}
                        onPress={() => handleEmail(editingClient.email)}
                        style={{ paddingVertical: 10 }}
                      >
                        <Mail size={14} color={GlassColors.accent} />
                        <Text style={styles.actionText}>Email</Text>
                      </GlassButton>
                    </View>
                  </GlassGroup>

                  {/* Contact Metadata */}
                  <GlassCard variant="clear" radius={16} style={{ padding: 13, gap: 5 }}>
                    {editingClient.contact_name ? (
                      <Text style={styles.metaText}>Contact: {editingClient.contact_name}</Text>
                    ) : null}
                    {editingClient.email ? (
                      <Text style={styles.metaText}>Email: {editingClient.email}</Text>
                    ) : null}
                    {editingClient.phone ? (
                      <Text style={styles.metaText}>Phone: {editingClient.phone}</Text>
                    ) : null}
                    {editingClient.country ? (
                      <View style={styles.metaRow}>
                        <Globe2 size={12} color={GlassColors.textMuted} />
                        <Text style={styles.metaText}>
                          {editingClient.country} · Tier: {editingClient.tier || "Standard"}
                        </Text>
                      </View>
                    ) : null}
                    {editingClient.notes ? (
                      <Text style={[styles.metaText, { marginTop: 4, color: GlassColors.textMuted }]}>
                        {editingClient.notes}
                      </Text>
                    ) : null}
                  </GlassCard>

                  {/* Live Financials & Linked Documents */}
                  {loadingDossier ? (
                    <ActivityIndicator color={GlassColors.accent} style={{ marginVertical: 18 }} />
                  ) : dossier?.financials ? (
                    <>
                      <GlassCard variant="accent" radius={18} style={styles.finCard}>
                        <View style={styles.cardTopRow}>
                          <Text style={styles.finLabel}>CLIENT FINANCIALS</Text>
                          <Text style={styles.finStatus}>
                            {dossier.financials.paymentStatus.replace("_", " ")}
                          </Text>
                        </View>
                        <View style={styles.finGrid}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.finSub}>Invoiced</Text>
                            <Text style={styles.finVal}>
                              {currency} {dossier.financials.totalInvoiced.toLocaleString()}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.finSub}>Paid</Text>
                            <Text style={[styles.finVal, { color: GlassColors.success }]}>
                              {currency} {dossier.financials.totalPaid.toLocaleString()}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.finSub}>Balance</Text>
                            <Text style={[styles.finVal, { color: GlassColors.accent }]}>
                              {currency} {dossier.financials.unpaidBalance.toLocaleString()}
                            </Text>
                          </View>
                        </View>
                      </GlassCard>

                      {(dossier.invoices?.length || 0) > 0 ? (
                        <View style={{ gap: 6 }}>
                          <Text style={styles.sectionLabel}>
                            INVOICES ({dossier.invoices?.length})
                          </Text>
                          {dossier.invoices?.slice(0, 5).map((inv) => (
                            <Pressable
                              key={inv.id}
                              onPress={() => viewRemoteDocument("invoices", inv.id)}
                              style={styles.docRow}
                            >
                              <Text style={styles.docTitle} numberOfLines={1}>
                                {inv.invoice_number} · {inv.status}
                              </Text>
                              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                                <Text style={styles.docAmt}>
                                  {inv.currency} {Number(inv.amount || 0).toLocaleString()}
                                </Text>
                                <Eye size={13} color={GlassColors.accent} />
                              </View>
                            </Pressable>
                          ))}
                        </View>
                      ) : null}

                      {(dossier.quotes?.length || 0) > 0 ? (
                        <View style={{ gap: 6 }}>
                          <Text style={styles.sectionLabel}>
                            QUOTES ({dossier.quotes?.length})
                          </Text>
                          {dossier.quotes?.slice(0, 5).map((qt) => (
                            <Pressable
                              key={qt.id}
                              onPress={() => viewRemoteDocument("quotes", qt.id)}
                              style={styles.docRow}
                            >
                              <Text style={styles.docTitle} numberOfLines={1}>
                                {qt.quote_number} · {qt.status}
                              </Text>
                              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                                <Text style={styles.docAmt}>
                                  {qt.currency} {Number(qt.amount || 0).toLocaleString()}
                                </Text>
                                <Eye size={13} color={GlassColors.accent} />
                              </View>
                            </Pressable>
                          ))}
                        </View>
                      ) : null}
                    </>
                  ) : !isOnline ? (
                    <Text style={styles.emptyText}>
                      Connect online to view live invoices, quotes, and payment history.
                    </Text>
                  ) : null}
                </>
              ) : (
                <>
                  <GlassInput
                    value={name}
                    onChangeText={setName}
                    placeholder="Client / Company Name *"
                  />
                  <GlassInput
                    value={contactName}
                    onChangeText={setContactName}
                    placeholder="Contact Person (e.g. Jane Banda)"
                  />
                  <GlassInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder="Email address"
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                  <GlassInput
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="Phone / WhatsApp"
                    keyboardType="phone-pad"
                  />
                  <GlassInput
                    value={country}
                    onChangeText={setCountry}
                    placeholder="Country (e.g. Zambia, South Africa)"
                  />
                  <View style={styles.tierRow}>
                    {TIERS.map((t) => {
                      const active = tier === t;
                      return (
                        <Pressable
                          key={t}
                          onPress={() => setTier(t)}
                          style={[styles.tierChip, active && styles.tierChipActive]}
                        >
                          <Text style={[styles.tierChipText, active && styles.tierChipTextActive]}>
                            {t}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <GlassInput
                    value={notes}
                    onChangeText={setNotes}
                    placeholder="CRM Notes (project preferences, billing notes...)"
                    multiline
                    style={{ minHeight: 70, textAlignVertical: "top" }}
                  />
                  <GlassButton
                    onPress={handleSaveClient}
                    disabled={savingEdit}
                    style={{ marginTop: 4 }}
                  >
                    {savingEdit ? (
                      <ActivityIndicator color={GlassColors.accentDark} />
                    ) : (
                      <Text style={styles.saveBtnText}>
                        {editingClient ? "Save Changes" : "Save Client"}
                      </Text>
                    )}
                  </GlassButton>
                  {editingClient ? (
                    <GlassButton
                      variant="danger"
                      onPress={handleDeleteClient}
                      disabled={savingEdit}
                    >
                      <Trash2 size={15} color={GlassColors.danger} />
                      <Text style={styles.deleteBtnText}>Delete Client</Text>
                    </GlassButton>
                  ) : null}
                </>
              )}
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
  search: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 11 },
  emptyBox: { padding: 20, marginTop: 8 },
  emptyText: { color: GlassColors.textSecondary, fontSize: 13 },
  card: { padding: 15, marginBottom: 9, gap: 5 },
  cardTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardName: { color: GlassColors.text, fontSize: 15.5, fontWeight: "700", flex: 1 },
  tierBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(250, 204, 21, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.35)",
  },
  tierBadgeText: { color: GlassColors.accent, fontSize: 9.5, fontWeight: "800" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  metaText: { color: GlassColors.textSecondary, fontSize: 12.5 },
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
  modalTitle: { color: GlassColors.text, fontSize: 18, fontWeight: "800", flex: 1 },
  closePill: { width: 32, height: 32, paddingHorizontal: 0, paddingVertical: 0 },
  segmentRow: { flexDirection: "row", padding: 4, gap: 6 },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 8,
    borderRadius: 999,
  },
  segmentBtnActive: { backgroundColor: GlassColors.accent },
  segmentText: { color: GlassColors.textSecondary, fontSize: 12, fontWeight: "700" },
  segmentTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  contactActionRow: { flexDirection: "row", gap: 8 },
  actionText: { color: GlassColors.text, fontSize: 12, fontWeight: "700" },
  finCard: { padding: 14, gap: 10 },
  finLabel: { color: GlassColors.accent, fontSize: 10.5, fontWeight: "800", letterSpacing: 0.8 },
  finStatus: { color: GlassColors.success, fontSize: 10.5, fontWeight: "800" },
  finGrid: { flexDirection: "row", gap: 8 },
  finSub: { color: GlassColors.textMuted, fontSize: 11 },
  finVal: { color: GlassColors.text, fontSize: 13.5, fontWeight: "800", marginTop: 2 },
  sectionLabel: { color: GlassColors.textMuted, fontSize: 10.5, fontWeight: "800", letterSpacing: 0.8 },
  docRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.09)",
  },
  docTitle: { color: GlassColors.text, fontSize: 12.5, fontWeight: "600", flex: 1 },
  docAmt: { color: GlassColors.accent, fontSize: 12.5, fontWeight: "800" },
  tierRow: { flexDirection: "row", gap: 8 },
  tierChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  tierChipActive: { backgroundColor: GlassColors.accent, borderColor: GlassColors.accent },
  tierChipText: { color: GlassColors.textSecondary, fontSize: 12, fontWeight: "700" },
  tierChipTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  saveBtnText: { color: GlassColors.accentDark, fontSize: 15, fontWeight: "800" },
  deleteBtnText: { color: GlassColors.danger, fontSize: 14, fontWeight: "700" },
});
