import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { RefreshCw, Wifi, WifiOff, Package, Users, Receipt, AlertTriangle, CreditCard } from "lucide-react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/lib/auth-context";
import {
  listLocalClients,
  listLocalProducts,
  listLocalReceipts,
  type LocalReceipt,
} from "@/lib/db";

export default function DashboardScreen() {
  const router = useRouter();
  const { user, isOnline, isSyncing, pendingCount, lastSyncedAt, syncVersion, triggerSync } =
    useAuth();
  const [clientCount, setClientCount] = useState(0);
  const [productCount, setProductCount] = useState(0);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [totalSales, setTotalSales] = useState(0);
  const [recentReceipts, setRecentReceipts] = useState<LocalReceipt[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      const [clients, products, receipts] = await Promise.all([
        listLocalClients(),
        listLocalProducts(),
        listLocalReceipts(10),
      ]);
      if (!active) return;
      setClientCount(clients.length);
      setProductCount(products.length);
      setLowStockCount(
        products.filter((p) => p.track_inventory === 1 && p.stock_quantity <= p.low_stock_threshold)
          .length
      );
      setTotalSales(receipts.reduce((sum, r) => sum + Number(r.amount || 0), 0));
      setRecentReceipts(receipts);
    })();
    return () => {
      active = false;
    };
  }, [syncVersion]);

  const currency = user?.baseCurrency || "USD";

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={isSyncing}
            onRefresh={() => {
              void triggerSync();
            }}
            tintColor="#FACC15"
          />
        }
      >
        {/* Header */}
        <View style={styles.topBar}>
          <Image
            source={require("@/assets/images/logo-dark.png")}
            style={styles.logo}
            resizeMode="contain"
          />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={[styles.statusPill, isOnline ? styles.onlinePill : styles.offlinePill]}>
              {isOnline ? (
                <Wifi size={12} color="#34D399" />
              ) : (
                <WifiOff size={12} color="#FBBF24" />
              )}
              <Text style={[styles.statusText, isOnline ? styles.onlineText : styles.offlineText]}>
                {isOnline ? "Online" : "Offline"}
              </Text>
            </View>
            <Pressable
              onPress={() => router.push("/(tabs)/billing")}
              style={styles.accountPill}
            >
              <CreditCard size={13} color="#FACC15" />
              <Text style={styles.accountPillText}>Plan</Text>
            </Pressable>
          </View>
        </View>

        <Text style={styles.greeting}>
          Welcome back, {user?.name?.split(" ")[0] || "Founder"}
        </Text>
        <Text style={styles.orgSub}>
          {user?.organizationName || "DoneAsap Workspace"} · Local SQLite Active
        </Text>

        {/* Sync Banner */}
        <View style={styles.syncCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.syncTitle}>
              {pendingCount > 0
                ? `${pendingCount} offline change${pendingCount === 1 ? "" : "s"} queued`
                : "All data synced with CloudHike"}
            </Text>
            <Text style={styles.syncMeta}>
              {lastSyncedAt
                ? `Last synced ${new Date(lastSyncedAt).toLocaleTimeString()}`
                : "Tap Sync Now to pull workspace records"}
            </Text>
          </View>
          <Pressable
            onPress={() => triggerSync()}
            disabled={isSyncing || !isOnline}
            style={({ pressed }) => [
              styles.syncBtn,
              (pressed || isSyncing || !isOnline) && { opacity: 0.6 },
            ]}
          >
            {isSyncing ? (
              <ActivityIndicator size="small" color="#040508" />
            ) : (
              <RefreshCw size={14} color="#040508" />
            )}
            <Text style={styles.syncBtnText}>{isSyncing ? "Syncing" : "Sync Now"}</Text>
          </Pressable>
        </View>

        {/* KPI Grid */}
        <View style={styles.grid}>
          <View style={styles.kpiCard}>
            <Receipt size={18} color="#FACC15" />
            <Text style={styles.kpiValue}>
              {currency} {totalSales.toLocaleString()}
            </Text>
            <Text style={styles.kpiLabel}>Recent Receipts</Text>
          </View>
          <View style={styles.kpiCard}>
            <Users size={18} color="#38BDF8" />
            <Text style={styles.kpiValue}>{clientCount}</Text>
            <Text style={styles.kpiLabel}>CRM Clients</Text>
          </View>
          <View style={styles.kpiCard}>
            <Package size={18} color="#A78BFA" />
            <Text style={styles.kpiValue}>{productCount}</Text>
            <Text style={styles.kpiLabel}>Catalog Items</Text>
          </View>
          <View style={styles.kpiCard}>
            <AlertTriangle size={18} color={lowStockCount > 0 ? "#F87171" : "#34D399"} />
            <Text style={styles.kpiValue}>{lowStockCount}</Text>
            <Text style={styles.kpiLabel}>Low Stock Alerts</Text>
          </View>
        </View>

        {/* Recent Receipts */}
        <Text style={styles.sectionTitle}>Recent Sales &amp; Receipts</Text>
        {recentReceipts.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No receipts yet. Record a Walk-in Sale in the POS tab — even offline!
            </Text>
          </View>
        ) : (
          recentReceipts.map((r) => (
            <View key={r.id} style={styles.rowCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{r.client_name}</Text>
                <Text style={styles.rowSub}>
                  {r.receipt_number} · {r.rail || "POS"}
                </Text>
              </View>
              <Text style={styles.rowAmount}>
                {r.currency} {Number(r.amount || 0).toLocaleString()}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#040508" },
  container: { padding: 20, paddingBottom: 40 },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 18,
  },
  logo: { width: 130, height: 30 },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  onlinePill: { backgroundColor: "rgba(16,185,129,0.12)", borderColor: "rgba(16,185,129,0.35)" },
  offlinePill: { backgroundColor: "rgba(251,191,36,0.12)", borderColor: "rgba(251,191,36,0.35)" },
  statusText: { fontSize: 11, fontWeight: "700" },
  onlineText: { color: "#34D399" },
  offlineText: { color: "#FBBF24" },
  accountPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(250,204,21,0.12)",
    borderWidth: 1,
    borderColor: "rgba(250,204,21,0.35)",
  },
  accountPillText: { color: "#FACC15", fontSize: 11, fontWeight: "700" },
  greeting: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  orgSub: { color: "#94A3B8", fontSize: 12, marginTop: 2, marginBottom: 16 },
  syncCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 18,
    padding: 14,
    marginBottom: 18,
  },
  syncTitle: { color: "#F8FAFC", fontSize: 13, fontWeight: "700" },
  syncMeta: { color: "#94A3B8", fontSize: 11, marginTop: 2 },
  syncBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FACC15",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  syncBtnText: { color: "#040508", fontSize: 12, fontWeight: "800" },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 22,
  },
  kpiCard: {
    width: "48%",
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 18,
    padding: 16,
    gap: 6,
  },
  kpiValue: { color: "#F8FAFC", fontSize: 20, fontWeight: "800", marginTop: 4 },
  kpiLabel: { color: "#94A3B8", fontSize: 11, fontWeight: "600" },
  sectionTitle: {
    color: "#F8FAFC",
    fontSize: 15,
    fontWeight: "800",
    marginBottom: 10,
  },
  emptyBox: {
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 16,
    padding: 20,
  },
  emptyText: { color: "#94A3B8", fontSize: 13, lineHeight: 19 },
  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
  },
  rowTitle: { color: "#F8FAFC", fontSize: 14, fontWeight: "700" },
  rowSub: { color: "#94A3B8", fontSize: 11, marginTop: 2 },
  rowAmount: { color: "#FACC15", fontSize: 14, fontWeight: "800" },
});
