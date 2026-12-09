import React, { useEffect, useState } from "react";
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Plus, Mail, Phone, X } from "lucide-react-native";
import { useAuth } from "@/lib/auth-context";
import { listLocalClients, type LocalClient } from "@/lib/db";
import { enqueueOfflineClientCreate } from "@/lib/sync";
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

export default function ClientsScreen() {
  const bottomPad = useLiquidTabBottomPadding();
  const { user, isOnline, syncVersion, triggerSync, refreshLocalCounters } = useAuth();
  const [clients, setClients] = useState<LocalClient[]>([]);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  useEffect(() => {
    listLocalClients().then(setClients).catch(() => {});
  }, [syncVersion]);

  const filtered = clients.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      (c.email || "").toLowerCase().includes(search.toLowerCase())
  );

  const handleAddClient = async () => {
    if (!name.trim()) {
      Alert.alert("Required", "Please enter a client or company name.");
      return;
    }
    await enqueueOfflineClientCreate({
      name: name.trim(),
      email: email.trim() || undefined,
      phone: phone.trim() || undefined,
      currency: user?.baseCurrency || "USD",
    });
    setName("");
    setEmail("");
    setPhone("");
    setModalOpen(false);
    await refreshLocalCounters();
    if (isOnline) {
      triggerSync().catch(() => {});
    }
  };

  return (
    <LiquidScreen edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerTextWrap}>
            <Text style={styles.title} numberOfLines={1}>
              CRM Clients
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              Offline-ready · Auto-syncs to DoneAsap
            </Text>
          </View>
          <GlassPill variant="accent" onPress={() => setModalOpen(true)} style={styles.addPill}>
            <Plus size={15} color={GlassColors.accent} />
            <Text style={styles.addBtnText}>Add</Text>
          </GlassPill>
        </View>
        <GlassInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search clients..."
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
          <GlassCard radius={20} style={styles.card}>
            <Text style={styles.cardName} numberOfLines={1}>
              {item.name}
            </Text>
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
        )}
      />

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
              <Text style={styles.modalTitle}>New Client (Offline-Ready)</Text>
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
                value={name}
                onChangeText={setName}
                placeholder="Client / Company Name *"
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
              <GlassButton onPress={handleAddClient} style={{ marginTop: 4 }}>
                <Text style={styles.saveBtnText}>Save Client</Text>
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
  search: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 11 },
  emptyBox: { padding: 20, marginTop: 8 },
  emptyText: { color: GlassColors.textSecondary, fontSize: 13 },
  card: {
    padding: 15,
    marginBottom: 9,
    gap: 5,
  },
  cardName: { color: GlassColors.text, fontSize: 15, fontWeight: "700" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  metaText: { color: GlassColors.textSecondary, fontSize: 12.5, flex: 1 },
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
  saveBtnText: { color: GlassColors.accentDark, fontSize: 15, fontWeight: "800" },
});
