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
import { Plus, Mail, Phone, X } from "lucide-react-native";
import { useAuth } from "@/lib/auth-context";
import { listLocalClients, type LocalClient } from "@/lib/db";
import { enqueueOfflineClientCreate } from "@/lib/sync";

export default function ClientsScreen() {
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
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>CRM Clients</Text>
            <Text style={styles.subtitle}>Offline-ready · Auto-syncs to CloudHike</Text>
          </View>
          <Pressable onPress={() => setModalOpen(true)} style={styles.addBtn}>
            <Plus size={16} color="#040508" />
            <Text style={styles.addBtnText}>Add</Text>
          </Pressable>
        </View>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search clients..."
          placeholderTextColor="#64748B"
          style={styles.search}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No clients found. Tap Add to create one offline or Sync Now on Dashboard.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.cardName}>{item.name}</Text>
            {item.email ? (
              <View style={styles.metaRow}>
                <Mail size={12} color="#94A3B8" />
                <Text style={styles.metaText}>{item.email}</Text>
              </View>
            ) : null}
            {item.phone ? (
              <View style={styles.metaRow}>
                <Phone size={12} color="#94A3B8" />
                <Text style={styles.metaText}>{item.phone}</Text>
              </View>
            ) : null}
          </View>
        )}
      />

      <Modal visible={modalOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>New Client (Offline-Ready)</Text>
              <Pressable onPress={() => setModalOpen(false)}>
                <X size={20} color="#94A3B8" />
              </Pressable>
            </View>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Client / Company Name *"
              placeholderTextColor="#64748B"
              style={styles.input}
            />
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email address"
              placeholderTextColor="#64748B"
              keyboardType="email-address"
              autoCapitalize="none"
              style={styles.input}
            />
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="Phone / WhatsApp"
              placeholderTextColor="#64748B"
              keyboardType="phone-pad"
              style={styles.input}
            />
            <Pressable onPress={handleAddClient} style={styles.saveBtn}>
              <Text style={styles.saveBtnText}>Save Client</Text>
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
  search: {
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: "#F8FAFC",
    fontSize: 14,
  },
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
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    gap: 4,
  },
  cardName: { color: "#F8FAFC", fontSize: 15, fontWeight: "700" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  metaText: { color: "#94A3B8", fontSize: 12 },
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
  modalTitle: { color: "#F8FAFC", fontSize: 17, fontWeight: "800" },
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
    marginTop: 6,
  },
  saveBtnText: { color: "#040508", fontSize: 15, fontWeight: "800" },
});
