import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import {
  Plug,
  X,
  WifiOff,
  CheckCircle2,
  ExternalLink,
  Unplug,
  Activity,
} from "lucide-react-native";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassPill,
  LiquidScreen,
} from "@/components/liquid-glass";

interface ComposioApp {
  slug: string;
  name: string;
  category?: string;
  description?: string;
  isConnected: boolean;
  status: string;
  accountIdentifier?: string | null;
}

// Instant 0ms curated catalog so the screen never flashes an empty spinner on cold open
const DEFAULT_COMPOSIO_APPS: ComposioApp[] = [
  {
    slug: "gmail",
    name: "Gmail",
    category: "email",
    description:
      "Send client invoices, quote follow-ups, and payment confirmations directly from your business email.",
    isConnected: false,
    status: "NOT_CONNECTED",
  },
  {
    slug: "outlook",
    name: "Microsoft Outlook",
    category: "email",
    description:
      "Connect Microsoft 365 Exchange and Outlook to send corporate invoices and schedule executive meetings.",
    isConnected: false,
    status: "NOT_CONNECTED",
  },
  {
    slug: "googledocs",
    name: "Google Docs",
    category: "docs",
    description:
      "Generate live Google Docs for contracts, Statements of Work (SOW), executive briefs, and project scopes.",
    isConnected: false,
    status: "NOT_CONNECTED",
  },
  {
    slug: "googlesheets",
    name: "Google Sheets",
    category: "docs",
    description:
      "Stream cleared revenue, expense items, and tax ledger records into live Google Sheets workbooks.",
    isConnected: false,
    status: "NOT_CONNECTED",
  },
  {
    slug: "notion",
    name: "Notion",
    category: "docs",
    description:
      "Sync client relationship records, deal pipelines, and contracts directly into your Notion workspace databases.",
    isConnected: false,
    status: "NOT_CONNECTED",
  },
  {
    slug: "facebook",
    name: "Meta Ads & Pages",
    category: "advertising",
    description:
      "Manage Facebook & Instagram campaigns, launch retargeting ads, and publish business announcements.",
    isConnected: false,
    status: "NOT_CONNECTED",
  },
  {
    slug: "linkedin",
    name: "LinkedIn Ads & Feed",
    category: "advertising",
    description:
      "Run B2B targeted sponsored updates, promote case studies, and share executive thought leadership.",
    isConnected: false,
    status: "NOT_CONNECTED",
  },
  {
    slug: "twitter",
    name: "X (formerly Twitter)",
    category: "advertising",
    description:
      "Publish promotional tweets, launch product releases, and engage with enterprise communities.",
    isConnected: false,
    status: "NOT_CONNECTED",
  },
  {
    slug: "slack",
    name: "Slack",
    category: "messaging",
    description:
      "Broadcast instant channel alerts when invoices are cleared, quotes are approved, or contracts are signed.",
    isConnected: false,
    status: "NOT_CONNECTED",
  },
  {
    slug: "discord",
    name: "Discord",
    category: "messaging",
    description:
      "Post real-time system alerts, client onboarding notifications, and team updates to your Discord server.",
    isConnected: false,
    status: "NOT_CONNECTED",
  },
  {
    slug: "hubspot",
    name: "HubSpot",
    category: "crm",
    description:
      "Two-way synchronization for client contact information, company accounts, and pipeline deal stages.",
    isConnected: false,
    status: "NOT_CONNECTED",
  },
  {
    slug: "github",
    name: "GitHub",
    category: "crm",
    description:
      "Connect your engineering repos to automatically create issues for custom client development tasks.",
    isConnected: false,
    status: "NOT_CONNECTED",
  },
];

interface ComposioLog {
  id: string;
  appName?: string;
  app_name?: string;
  actionName?: string;
  action_name?: string;
  status?: string;
  createdAt?: string;
  created_at?: string;
}

export default function IntegrationsScreen() {
  const router = useRouter();
  const { isOnline } = useAuth();
  const [tab, setTab] = useState<"apps" | "logs">("apps");
  const [apps, setApps] = useState<ComposioApp[]>(DEFAULT_COMPOSIO_APPS);
  const [logs, setLogs] = useState<ComposioLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busySlug, setBusySlug] = useState<string | null>(null);

  const loadData = useCallback(async (isPullRefresh = false) => {
    if (!isOnline) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (isPullRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const [appsRes, logsRes] = await Promise.all([
        apiFetch<{ apps?: ComposioApp[] }>("/api/composio/apps"),
        apiFetch<{ logs?: ComposioLog[] }>("/api/composio/logs?limit=25"),
      ]);
      if (appsRes.ok && Array.isArray(appsRes.data?.apps) && appsRes.data.apps.length > 0) {
        setApps(appsRes.data.apps);
      }
      if (logsRes.ok && Array.isArray(logsRes.data?.logs)) {
        setLogs(logsRes.data.logs);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isOnline]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleConnect = async (app: ComposioApp) => {
    setBusySlug(app.slug);
    try {
      const res = await apiFetch<{
        success?: boolean;
        redirectUrl?: string;
        simulated?: boolean;
        message?: string;
      }>("/api/composio/connect", {
        method: "POST",
        body: JSON.stringify({ appName: app.slug }),
      });

      if (!res.ok) {
        Alert.alert("Connection Error", res.error || "Could not start OAuth connection.");
        return;
      }

      if (res.data?.redirectUrl) {
        await Linking.openURL(res.data.redirectUrl);
        Alert.alert(
          `Complete ${app.name} Sign-In`,
          `Finish authorizing ${app.name} in your browser, then pull down to refresh this screen.`
        );
      } else {
        await loadData();
        Alert.alert("Connected", res.data?.message || `${app.name} is now connected.`);
      }
    } finally {
      setBusySlug(null);
    }
  };

  const handleDisconnect = (app: ComposioApp) => {
    Alert.alert(
      `Disconnect ${app.name}?`,
      "Your AI agents will no longer be able to execute actions in this app until you reconnect it.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Disconnect",
          style: "destructive",
          onPress: async () => {
            setBusySlug(app.slug);
            try {
              const res = await apiFetch("/api/composio/disconnect", {
                method: "DELETE",
                body: JSON.stringify({ appName: app.slug }),
              });
              if (!res.ok) {
                Alert.alert("Error", res.error || "Could not disconnect app.");
                return;
              }
              await loadData();
            } finally {
              setBusySlug(null);
            }
          },
        },
      ]
    );
  };

  const connectedCount = apps.filter((a) => a.isConnected).length;

  return (
    <LiquidScreen edges={["top", "bottom"]}>
      <View style={styles.header}>
        <View style={styles.topRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={1}>
              Composio Integrations
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {connectedCount} connected app{connectedCount === 1 ? "" : "s"} · OAuth for AI Agents
            </Text>
          </View>
          <GlassPill onPress={() => router.back()} style={styles.closePill}>
            <X size={16} color={GlassColors.text} />
          </GlassPill>
        </View>

        <GlassCard radius={999} style={styles.segmentRow}>
          <Pressable
            onPress={() => setTab("apps")}
            style={[styles.segmentBtn, tab === "apps" && styles.segmentBtnActive]}
          >
            <Plug
              size={13}
              color={tab === "apps" ? GlassColors.accentDark : GlassColors.textSecondary}
            />
            <Text style={[styles.segmentText, tab === "apps" && styles.segmentTextActive]}>
              Apps ({apps.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setTab("logs")}
            style={[styles.segmentBtn, tab === "logs" && styles.segmentBtnActive]}
          >
            <Activity
              size={13}
              color={tab === "logs" ? GlassColors.accentDark : GlassColors.textSecondary}
            />
            <Text style={[styles.segmentText, tab === "logs" && styles.segmentTextActive]}>
              Activity Logs ({logs.length})
            </Text>
          </Pressable>
        </GlassCard>
      </View>

      {!isOnline ? (
        <GlassCard variant="warning" style={styles.offlineBox}>
          <WifiOff size={22} color={GlassColors.warning} />
          <Text style={styles.offlineTitle}>Internet Required</Text>
          <Text style={styles.offlineText}>
            Reconnect to manage Composio OAuth connections for Gmail, Slack, LinkedIn, and more.
          </Text>
        </GlassCard>
      ) : tab === "apps" ? (
        <FlatList
          data={apps}
          keyExtractor={(item) => item.slug}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadData(true)}
              tintColor={GlassColors.accent}
            />
          }
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={GlassColors.accent} style={{ marginTop: 40 }} />
            ) : (
              <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
                <Text style={styles.emptyText}>No Composio apps available yet. Pull to refresh.</Text>
              </GlassCard>
            )
          }
          renderItem={({ item }) => {
            const isBusy = busySlug === item.slug;
            return (
              <GlassCard
                radius={20}
                variant={item.isConnected ? "success" : "regular"}
                style={styles.appCard}
              >
                <View style={styles.appTop}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={styles.nameRow}>
                      <Text style={styles.appName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      {item.isConnected ? (
                        <View style={styles.connectedBadge}>
                          <CheckCircle2 size={11} color={GlassColors.success} />
                          <Text style={styles.connectedText}>CONNECTED</Text>
                        </View>
                      ) : null}
                    </View>
                    {item.description ? (
                      <Text style={styles.appDesc} numberOfLines={2}>
                        {item.description}
                      </Text>
                    ) : null}
                    {item.accountIdentifier ? (
                      <Text style={styles.accountId} numberOfLines={1}>
                        Account: {item.accountIdentifier}
                      </Text>
                    ) : null}
                  </View>
                </View>

                {item.isConnected ? (
                  <GlassButton
                    variant="danger"
                    onPress={() => handleDisconnect(item)}
                    disabled={isBusy}
                    style={{ paddingVertical: 10 }}
                  >
                    {isBusy ? (
                      <ActivityIndicator color={GlassColors.danger} size="small" />
                    ) : (
                      <>
                        <Unplug size={13} color={GlassColors.danger} />
                        <Text style={styles.disconnectText}>Disconnect</Text>
                      </>
                    )}
                  </GlassButton>
                ) : (
                  <GlassButton
                    variant="primary"
                    onPress={() => handleConnect(item)}
                    disabled={isBusy}
                    style={{ paddingVertical: 10 }}
                  >
                    {isBusy ? (
                      <ActivityIndicator color={GlassColors.accentDark} size="small" />
                    ) : (
                      <>
                        <ExternalLink size={13} color={GlassColors.accentDark} />
                        <Text style={styles.connectText}>Connect {item.name}</Text>
                      </>
                    )}
                  </GlassButton>
                )}
              </GlassCard>
            );
          }}
        />
      ) : (
        <FlatList
          data={logs}
          keyExtractor={(item, idx) => item.id || String(idx)}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadData(true)}
              tintColor={GlassColors.accent}
            />
          }
          ListEmptyComponent={
            <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
              <Text style={styles.emptyText}>No Composio action logs recorded yet.</Text>
            </GlassCard>
          }
          renderItem={({ item }) => (
            <GlassCard radius={18} style={styles.logCard}>
              <View style={styles.nameRow}>
                <Text style={styles.appName} numberOfLines={1}>
                  {(item.appName || item.app_name || "App").toUpperCase()}
                </Text>
                <Text style={styles.logStatus}>{(item.status || "OK").toUpperCase()}</Text>
              </View>
              <Text style={styles.appDesc} numberOfLines={2}>
                {item.actionName || item.action_name || "Tool Execution"}
              </Text>
              {item.createdAt || item.created_at ? (
                <Text style={styles.accountId}>
                  {new Date(item.createdAt || item.created_at || "").toLocaleString()}
                </Text>
              ) : null}
            </GlassCard>
          )}
        />
      )}
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, gap: 12 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  title: { color: GlassColors.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 12, marginTop: 2 },
  closePill: { width: 36, height: 36, paddingHorizontal: 0, paddingVertical: 0 },
  segmentRow: { flexDirection: "row", padding: 4, gap: 6 },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 999,
  },
  segmentBtnActive: { backgroundColor: GlassColors.accent },
  segmentText: { color: GlassColors.textSecondary, fontSize: 12.5, fontWeight: "700" },
  segmentTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  list: { paddingHorizontal: 16, paddingBottom: 36 },
  offlineBox: { marginHorizontal: 16, padding: 22, alignItems: "center", gap: 8 },
  offlineTitle: { color: GlassColors.warning, fontSize: 15, fontWeight: "800" },
  offlineText: { color: GlassColors.textSecondary, fontSize: 12.5, textAlign: "center", lineHeight: 18 },
  emptyBox: { padding: 20 },
  emptyText: { color: GlassColors.textSecondary, fontSize: 13 },
  appCard: { padding: 15, marginBottom: 10, gap: 10 },
  appTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  nameRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  appName: { color: GlassColors.text, fontSize: 15.5, fontWeight: "800", flex: 1 },
  connectedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(52, 211, 153, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(52, 211, 153, 0.36)",
  },
  connectedText: { color: GlassColors.success, fontSize: 9.5, fontWeight: "800", letterSpacing: 0.5 },
  appDesc: { color: GlassColors.textSecondary, fontSize: 12.5, lineHeight: 17, marginTop: 3 },
  accountId: { color: GlassColors.textMuted, fontSize: 11, marginTop: 4 },
  connectText: { color: GlassColors.accentDark, fontSize: 13.5, fontWeight: "800" },
  disconnectText: { color: GlassColors.danger, fontSize: 13.5, fontWeight: "700" },
  logCard: { padding: 14, marginBottom: 8, gap: 4 },
  logStatus: { color: GlassColors.accent, fontSize: 10.5, fontWeight: "800" },
});
