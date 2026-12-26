import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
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
  Settings,
  Mail,
  Plug,
  MessageSquare,
  FolderKanban,
} from "lucide-react-native";
import { useRouter } from "expo-router";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  listLocalClients,
  listLocalExpenses,
  listLocalInvoices,
  listLocalProducts,
  listLocalReceipts,
  type LocalExpense,
  type LocalInvoice,
  type LocalReceipt,
} from "@/lib/db";
import type { MetricInvoice, MetricReceipt } from "@/lib/finance-metrics";
import { OverviewTargetCard } from "@/components/finance/overview-target-card";
import { downloadRemotePdf, viewRemoteDocument } from "@/lib/documents";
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
  const [allInvoices, setAllInvoices] = useState<MetricInvoice[]>([]);
  const [allReceipts, setAllReceipts] = useState<MetricReceipt[]>([]);
  const [allExpenses, setAllExpenses] = useState<LocalExpense[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      const [clients, products, receipts, invoices, expenses] = await Promise.all([
        listLocalClients(),
        listLocalProducts(),
        listLocalReceipts(5000),
        listLocalInvoices(5000),
        listLocalExpenses(5000),
      ]);
      if (!active) return;
      const topTen = receipts.slice(0, 10);
      setClientCount(clients.length);
      setProductCount(products.length);
      setLowStockCount(
        products.filter((p) => p.track_inventory === 1 && p.stock_quantity <= p.low_stock_threshold)
          .length
      );
      setTotalSales(topTen.reduce((sum, r) => sum + Number(r.amount || 0), 0));
      setRecentReceipts(topTen);
      setAllInvoices(invoices as LocalInvoice[]);
      setAllReceipts(receipts);
      setAllExpenses(expenses);
    })();
    return () => {
      active = false;
    };
  }, [syncVersion]);

  useEffect(() => {
    if (!isOnline) return;
    let active = true;
    Promise.all([
      apiFetch<{ invoices?: MetricInvoice[] }>("/api/invoices"),
      apiFetch<{ receipts?: MetricReceipt[] }>("/api/receipts"),
    ])
      .then(([invRes, rcpRes]) => {
        if (!active) return;
        if (invRes.ok && Array.isArray(invRes.data?.invoices)) {
          setAllInvoices(invRes.data.invoices);
        }
        if (rcpRes.ok && Array.isArray(rcpRes.data?.receipts)) {
          setAllReceipts(rcpRes.data.receipts);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOnline, syncVersion]);

  const currency = user?.baseCurrency || "USD";

  const handleReceiptPress = (r: LocalReceipt) => {
    Alert.alert(
      `${r.receipt_number} · ${r.client_name}`,
      `${r.currency} ${Number(r.amount || 0).toLocaleString()} (${r.rail || "POS"})`,
      [
        {
          text: "View Receipt",
          onPress: () => {
            void viewRemoteDocument("receipts", r.id);
          },
        },
        {
          text: "Download PDF",
          onPress: () => {
            void downloadRemotePdf("receipts", r.id, `${r.receipt_number}.pdf`);
          },
        },
        {
          text: "Share Text",
          onPress: () => {
            void Share.share({
              title: `Receipt ${r.receipt_number}`,
              message: `Receipt ${r.receipt_number}\nClient: ${r.client_name}\nAmount: ${r.currency} ${Number(r.amount || 0).toLocaleString()}\nMethod: ${r.rail || "POS"}\nIssued via DoneAsap`,
            });
          },
        },
        { text: "Cancel", style: "cancel" },
      ]
    );
  };

  return (
    <LiquidScreen edges={["top"]}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.container, { paddingBottom: bottomPad }]}
        showsVerticalScrollIndicator={false}
        bounces
        alwaysBounceVertical
        overScrollMode="always"
        decelerationRate="normal"
        scrollEventThrottle={16}
        nestedScrollEnabled
        keyboardDismissMode="on-drag"
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={
          <RefreshControl
            refreshing={isSyncing}
            onRefresh={() => {
              void triggerSync();
            }}
            tintColor={GlassColors.accent}
            colors={[GlassColors.accent]}
            progressBackgroundColor="#0F172A"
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
          <GlassGroup spacing={6} style={styles.topPills}>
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
            <GlassPill
              onPress={() => router.push("/settings")}
              style={styles.iconOnlyPill}
            >
              <Settings size={14} color={GlassColors.text} />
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

        {/* Annual Revenue Target Card */}
        <OverviewTargetCard
          invoices={allInvoices}
          receipts={allReceipts}
          expenses={allExpenses}
          baseCurrency={currency}
          isOnline={isOnline}
          onPressManage={() =>
            router.push({
              pathname: "/(tabs)/finance",
              params: { tab: "expenses", section: "targets" },
            })
          }
        />

        {/* Workspace Tools Quick Actions */}
        <GlassSectionHeader title="Workspace Tools" />
        <View style={styles.toolsGrid}>
          <View style={styles.toolsRow}>
            <Pressable
              onPress={() => router.push("/team")}
              style={({ pressed }) => [styles.toolWrap, pressed && { opacity: 0.85 }]}
            >
              <GlassCard radius={20} style={styles.toolCard}>
                <View style={[styles.kpiOrb, { backgroundColor: "rgba(52, 211, 153, 0.16)", borderColor: "rgba(52, 211, 153, 0.34)" }]}>
                  <MessageSquare size={15} color={GlassColors.success} />
                </View>
                <Text style={styles.toolTitle} numberOfLines={1}>
                  Team &amp; Chat
                </Text>
                <Text style={styles.toolSub} numberOfLines={1}>
                  Channels &amp; Roster
                </Text>
              </GlassCard>
            </Pressable>

            <Pressable
              onPress={() => router.push("/projects")}
              style={({ pressed }) => [styles.toolWrap, pressed && { opacity: 0.85 }]}
            >
              <GlassCard radius={20} style={styles.toolCard}>
                <View style={[styles.kpiOrb, { backgroundColor: "rgba(250, 204, 21, 0.16)", borderColor: "rgba(250, 204, 21, 0.34)" }]}>
                  <FolderKanban size={15} color={GlassColors.accent} />
                </View>
                <Text style={styles.toolTitle} numberOfLines={1}>
                  Projects &amp; Tasks
                </Text>
                <Text style={styles.toolSub} numberOfLines={1}>
                  Deliverables
                </Text>
              </GlassCard>
            </Pressable>
          </View>

          <View style={styles.toolsRow}>
            <Pressable
              onPress={() => router.push("/email-dispatch")}
              style={({ pressed }) => [styles.toolWrap, pressed && { opacity: 0.85 }]}
            >
              <GlassCard radius={20} style={styles.toolCard}>
                <View style={[styles.kpiOrb, { backgroundColor: "rgba(56, 189, 248, 0.16)", borderColor: "rgba(56, 189, 248, 0.34)" }]}>
                  <Mail size={15} color={GlassColors.sky} />
                </View>
                <Text style={styles.toolTitle} numberOfLines={1}>
                  Email
                </Text>
                <Text style={styles.toolSub} numberOfLines={1}>
                  Dispatch
                </Text>
              </GlassCard>
            </Pressable>

            <Pressable
              onPress={() => router.push("/integrations")}
              style={({ pressed }) => [styles.toolWrap, pressed && { opacity: 0.85 }]}
            >
              <GlassCard radius={20} style={styles.toolCard}>
                <View style={[styles.kpiOrb, { backgroundColor: "rgba(167, 139, 250, 0.16)", borderColor: "rgba(167, 139, 250, 0.34)" }]}>
                  <Plug size={15} color={GlassColors.violet} />
                </View>
                <Text style={styles.toolTitle} numberOfLines={1}>
                  Composio
                </Text>
                <Text style={styles.toolSub} numberOfLines={1}>
                  App OAuth
                </Text>
              </GlassCard>
            </Pressable>

            <Pressable
              onPress={() => router.push("/settings")}
              style={({ pressed }) => [styles.toolWrap, pressed && { opacity: 0.85 }]}
            >
              <GlassCard radius={20} style={styles.toolCard}>
                <View style={[styles.kpiOrb, { backgroundColor: "rgba(250, 204, 21, 0.16)", borderColor: "rgba(250, 204, 21, 0.34)" }]}>
                  <Settings size={15} color={GlassColors.accent} />
                </View>
                <Text style={styles.toolTitle} numberOfLines={1}>
                  Settings
                </Text>
                <Text style={styles.toolSub} numberOfLines={1}>
                  Brand &amp; Tax
                </Text>
              </GlassCard>
            </Pressable>
          </View>
        </View>

        {/* Recent Receipts */}
        <View style={styles.sectionHeaderRow}>
          <GlassSectionHeader title="Recent Sales & Receipts" />
          <Pressable onPress={() => router.push("/receipts")} hitSlop={8}>
            <Text style={styles.seeAllLink}>See All →</Text>
          </Pressable>
        </View>
        {recentReceipts.length === 0 ? (
          <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No receipts yet. Record a Walk-in Sale in the POS tab — even offline!
            </Text>
          </GlassCard>
        ) : (
          recentReceipts.map((r) => (
            <Pressable
              key={r.id}
              onPress={() => handleReceiptPress(r)}
              style={({ pressed }) => [pressed && { opacity: 0.85 }]}
            >
              <GlassCard radius={20} interactive style={styles.rowCard}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {r.client_name}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {r.receipt_number} · {r.rail || "POS"} · Tap for PDF
                  </Text>
                </View>
                <Text style={styles.rowAmount}>
                  {r.currency} {Number(r.amount || 0).toLocaleString()}
                </Text>
              </GlassCard>
            </Pressable>
          ))
        )}
      </ScrollView>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  container: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 12 },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 6,
    marginBottom: 18,
  },
  logo: { width: 104, height: 26 },
  topPills: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 },
  compactPill: { paddingHorizontal: 10, paddingVertical: 6 },
  iconOnlyPill: { width: 32, height: 32, paddingHorizontal: 0, paddingVertical: 0 },
  toolsGrid: { gap: 9, marginBottom: 20 },
  toolsRow: { flexDirection: "row", gap: 9 },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  seeAllLink: { color: GlassColors.accent, fontSize: 12.5, fontWeight: "800", marginBottom: 8 },
  toolWrap: { flex: 1, minWidth: 0 },
  toolCard: { padding: 13, gap: 6 },
  toolTitle: { color: GlassColors.text, fontSize: 12.5, fontWeight: "800", marginTop: 2 },
  toolSub: { color: GlassColors.textMuted, fontSize: 10.5, fontWeight: "600" },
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
