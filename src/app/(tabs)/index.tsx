import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  RefreshCw,
  Wifi,
  WifiOff,
  Package,
  Users,
  Receipt,
  AlertTriangle,
  CreditCard,
} from "lucide-react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/lib/auth-context";
import {
  listLocalClients,
  listLocalProducts,
  listLocalReceipts,
  type LocalReceipt,
} from "@/lib/db";
import {
  GlassCard,
  GlassColors,
  GlassGroup,
  GlassPill,
  GlassSectionHeader,
  LiquidScreen,
  useLiquidTabBottomPadding,
} from "@/components/liquid-glass";

export default function DashboardScreen() {
  const router = useRouter();
  const bottomPad = useLiquidTabBottomPadding();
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
    <LiquidScreen edges={["top"]}>
      <ScrollView
        contentContainerStyle={[styles.container, { paddingBottom: bottomPad }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isSyncing}
            onRefresh={() => {
              void triggerSync();
            }}
            tintColor={GlassColors.accent}
          />
        }
      >
        {/* Top Bar */}
        <View style={styles.topBar}>
          <Image
            source={require("@/assets/images/logo-dark.png")}
            style={styles.logo}
            resizeMode="contain"
          />
          <GlassGroup spacing={8} style={styles.topPills}>
            <GlassPill variant={isOnline ? "success" : "warning"} style={styles.compactPill}>
              {isOnline ? (
                <Wifi size={12} color={GlassColors.success} />
              ) : (
                <WifiOff size={12} color={GlassColors.warning} />
              )}
              <Text style={[styles.statusText, isOnline ? styles.onlineText : styles.offlineText]}>
                {isOnline ? "Online" : "Offline"}
              </Text>
            </GlassPill>
            <GlassPill
              variant="accent"
              onPress={() => router.push("/billing")}
              style={styles.compactPill}
            >
              <CreditCard size={13} color={GlassColors.accent} />
              <Text style={styles.accountPillText}>Plan</Text>
            </GlassPill>
          </GlassGroup>
        </View>

        <Text style={styles.greeting}>
          Welcome back, {user?.name?.split(" ")[0] || "Founder"}
        </Text>
        <Text style={styles.orgSub}>
          {user?.organizationName || "DoneAsap Workspace"} · Offline Ready
        </Text>

        {/* Sync Banner */}
        <GlassCard style={styles.syncCard}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.syncTitle}>
              {pendingCount > 0
                ? `${pendingCount} offline change${pendingCount === 1 ? "" : "s"} queued`
                : "All data synced with DoneAsap"}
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
              (pressed || isSyncing || !isOnline) && { opacity: 0.65 },
            ]}
          >
            {isSyncing ? (
              <ActivityIndicator size="small" color={GlassColors.accentDark} />
            ) : (
              <RefreshCw size={13} color={GlassColors.accentDark} />
            )}
            <Text style={styles.syncBtnText}>{isSyncing ? "Syncing" : "Sync"}</Text>
          </Pressable>
        </GlassCard>

        {/* KPI Grid */}
        <View style={styles.grid}>
          <View style={styles.gridRow}>
            <GlassCard style={styles.kpiCard}>
              <View style={[styles.kpiOrb, { backgroundColor: "rgba(250, 204, 21, 0.16)", borderColor: "rgba(250, 204, 21, 0.34)" }]}>
                <Receipt size={16} color={GlassColors.accent} />
              </View>
              <Text
                style={styles.kpiValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {currency} {totalSales.toLocaleString()}
              </Text>
              <Text style={styles.kpiLabel} numberOfLines={1}>
                Recent Receipts
              </Text>
            </GlassCard>

            <GlassCard style={styles.kpiCard}>
              <View style={[styles.kpiOrb, { backgroundColor: "rgba(56, 189, 248, 0.16)", borderColor: "rgba(56, 189, 248, 0.34)" }]}>
                <Users size={16} color={GlassColors.sky} />
              </View>
              <Text
                style={styles.kpiValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {clientCount}
              </Text>
              <Text style={styles.kpiLabel} numberOfLines={1}>
                CRM Clients
              </Text>
            </GlassCard>
          </View>

          <View style={styles.gridRow}>
            <GlassCard style={styles.kpiCard}>
              <View style={[styles.kpiOrb, { backgroundColor: "rgba(167, 139, 250, 0.16)", borderColor: "rgba(167, 139, 250, 0.34)" }]}>
                <Package size={16} color={GlassColors.violet} />
              </View>
              <Text
                style={styles.kpiValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {productCount}
              </Text>
              <Text style={styles.kpiLabel} numberOfLines={1}>
                Catalog Items
              </Text>
            </GlassCard>

            <GlassCard style={styles.kpiCard}>
              <View
                style={[
                  styles.kpiOrb,
                  lowStockCount > 0
                    ? { backgroundColor: "rgba(248, 113, 113, 0.16)", borderColor: "rgba(248, 113, 113, 0.34)" }
                    : { backgroundColor: "rgba(52, 211, 153, 0.16)", borderColor: "rgba(52, 211, 153, 0.34)" },
                ]}
              >
                <AlertTriangle size={16} color={lowStockCount > 0 ? "#F87171" : GlassColors.success} />
              </View>
              <Text
                style={styles.kpiValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {lowStockCount}
              </Text>
              <Text style={styles.kpiLabel} numberOfLines={1}>
                Low Stock Alerts
              </Text>
            </GlassCard>
          </View>
        </View>

        {/* Recent Receipts */}
        <GlassSectionHeader title="Recent Sales & Receipts" />
        {recentReceipts.length === 0 ? (
          <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No receipts yet. Record a Walk-in Sale in the POS tab — even offline!
            </Text>
          </GlassCard>
        ) : (
          recentReceipts.map((r) => (
            <GlassCard key={r.id} radius={20} style={styles.rowCard}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {r.client_name}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {r.receipt_number} · {r.rail || "POS"}
                </Text>
              </View>
              <Text style={styles.rowAmount}>
                {r.currency} {Number(r.amount || 0).toLocaleString()}
              </Text>
            </GlassCard>
          ))
        )}
      </ScrollView>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 16, paddingTop: 12 },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginBottom: 18,
  },
  logo: { width: 114, height: 28 },
  topPills: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 },
  compactPill: { paddingHorizontal: 10, paddingVertical: 6 },
  statusText: { fontSize: 11, fontWeight: "700" },
  onlineText: { color: GlassColors.success },
  offlineText: { color: GlassColors.warning },
  accountPillText: { color: GlassColors.accent, fontSize: 11, fontWeight: "700" },
  greeting: {
    color: GlassColors.text,
    fontSize: 25,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  orgSub: {
    color: GlassColors.textSecondary,
    fontSize: 12.5,
    marginTop: 3,
    marginBottom: 18,
  },
  syncCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 15,
    marginBottom: 16,
  },
  syncTitle: { color: GlassColors.text, fontSize: 13.5, fontWeight: "700" },
  syncMeta: { color: GlassColors.textSecondary, fontSize: 11.5, marginTop: 2 },
  syncBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: GlassColors.accent,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    flexShrink: 0,
  },
  syncBtnText: { color: GlassColors.accentDark, fontSize: 12, fontWeight: "800" },
  grid: {
    gap: 10,
    marginBottom: 22,
  },
  gridRow: {
    flexDirection: "row",
    gap: 10,
  },
  kpiCard: {
    flex: 1,
    minWidth: 0,
    padding: 15,
    gap: 8,
  },
  kpiOrb: {
    width: 34,
    height: 34,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  kpiValue: {
    color: GlassColors.text,
    fontSize: 21,
    fontWeight: "800",
    letterSpacing: -0.4,
    marginTop: 2,
  },
  kpiLabel: { color: GlassColors.textSecondary, fontSize: 11.5, fontWeight: "600" },
  emptyBox: {
    padding: 20,
  },
  emptyText: { color: GlassColors.textSecondary, fontSize: 13, lineHeight: 19 },
  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 15,
    marginBottom: 9,
  },
  rowTitle: { color: GlassColors.text, fontSize: 14.5, fontWeight: "700" },
  rowSub: { color: GlassColors.textSecondary, fontSize: 11.5, marginTop: 2 },
  rowAmount: { color: GlassColors.accent, fontSize: 14.5, fontWeight: "800", flexShrink: 0 },
});
