import React, { useCallback, useEffect, useState } from "react";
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
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  Sparkles,
  CheckCircle2,
  Eye,
  WifiOff,
  X,
  Save,
  Trash2,
  Send,
  Bot,
  History,
  Radar,
  Plus,
  Pause,
  Play,
  Mail,
  Phone,
  UserPlus,
} from "lucide-react-native";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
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

type AiSubTab = "queue" | "fleet" | "runs" | "prospects";

interface ApprovalItem {
  id: string;
  agentName: string;
  title: string;
  description: string;
  toolName?: string | null;
  toolArgs?: Record<string, any> | null;
  status: string;
  timestamp: string;
}

interface WorkspaceAgent {
  id: string;
  name: string;
  role?: string | null;
  description?: string | null;
  status?: string | null;
  tasks_completed?: number | null;
}

interface AgentRunItem {
  id: string;
  agentName?: string;
  status?: string;
  inputPrompt?: string;
  finalOutput?: string;
  modelUsed?: string;
  toolsCalled?: string[];
  startedAt?: string;
}

interface AgentUsage {
  runsToday?: number;
  runsThisMonth?: number;
  activeKeySource?: string;
  activeModel?: string | null;
}

interface ProspectItem {
  id: string;
  company_name: string;
  contact_name?: string | null;
  email?: string | null;
  phone?: string | null;
  website_url?: string | null;
  email_verified?: boolean;
  phone_verified?: boolean;
  status?: string | null;
}

interface AgentRunResult {
  text: string;
  queuedApprovals?: number;
  toolsCalled?: string[];
  modelUsed?: string;
}

export default function ApprovalsScreen() {
  const bottomPad = useLiquidTabBottomPadding();
  const { user, isOnline, triggerSync } = useAuth();
  const [tab, setTab] = useState<AiSubTab>("queue");

  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [agents, setAgents] = useState<WorkspaceAgent[]>([]);
  const [runs, setRuns] = useState<AgentRunItem[]>([]);
  const [usage, setUsage] = useState<AgentUsage | null>(null);
  const [prospects, setProspects] = useState<ProspectItem[]>([]);

  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [promptText, setPromptText] = useState("");
  const [runningPrompt, setRunningPrompt] = useState(false);
  const [lastResult, setLastResult] = useState<AgentRunResult | null>(null);
  const [loading, setLoading] = useState(true);

  // Approval Review Modal
  const [selected, setSelected] = useState<ApprovalItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const [busy, setBusy] = useState(false);

  // Create Custom Agent Modal
  const [agentModalOpen, setAgentModalOpen] = useState(false);
  const [newAgentName, setNewAgentName] = useState("");
  const [newAgentRole, setNewAgentRole] = useState("");
  const [newAgentDesc, setNewAgentDesc] = useState("");
  const [creatingAgent, setCreatingAgent] = useState(false);

  // Prospect Discovery Scanner
  const [scanQuery, setScanQuery] = useState("");
  const [scanning, setScanning] = useState(false);

  const loadAll = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [approvalsRes, agentsRes, runsRes, prospectsRes] = await Promise.all([
        apiFetch<{ actions?: ApprovalItem[] }>("/api/agents/approvals"),
        apiFetch<{ agents?: WorkspaceAgent[] }>("/api/agents"),
        apiFetch<{ runs?: AgentRunItem[]; usage?: AgentUsage }>("/api/agents/runs"),
        apiFetch<{ prospects?: ProspectItem[] }>("/api/prospects"),
      ]);
      if (approvalsRes.ok && Array.isArray(approvalsRes.data?.actions)) {
        setItems(approvalsRes.data.actions.filter((a) => a.status === "pending_approval"));
      }
      if (agentsRes.ok && Array.isArray(agentsRes.data?.agents)) {
        setAgents(agentsRes.data.agents);
      }
      if (runsRes.ok && runsRes.data) {
        setRuns(Array.isArray(runsRes.data.runs) ? runsRes.data.runs : []);
        setUsage(runsRes.data.usage || null);
      }
      if (prospectsRes.ok && Array.isArray(prospectsRes.data?.prospects)) {
        setProspects(prospectsRes.data.prospects);
      }
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRunPrompt = async () => {
    const trimmed = promptText.trim();
    if (!trimmed) {
      Alert.alert("Enter a Prompt", "Tell your DoneAsap AI agent what to draft, research, or check.");
      return;
    }
    if (!isOnline) {
      Alert.alert("Offline", "Reconnect to run AI agents.");
      return;
    }
    setRunningPrompt(true);
    try {
      const res = await apiFetch<{
        success?: boolean;
        text?: string;
        queuedApprovals?: number;
        toolsCalled?: string[];
        modelUsed?: string;
      }>("/api/agents/prompt", {
        method: "POST",
        body: JSON.stringify({
          prompt: trimmed,
          agentId: selectedAgentId || undefined,
        }),
      });
      if (!res.ok) {
        Alert.alert("AI Agent Error", res.error || "Could not run prompt.");
        return;
      }
      setLastResult({
        text: res.data?.text || "Completed.",
        queuedApprovals: res.data?.queuedApprovals,
        toolsCalled: res.data?.toolsCalled,
        modelUsed: res.data?.modelUsed,
      });
      setPromptText("");
      await loadAll();
    } finally {
      setRunningPrompt(false);
    }
  };

  const openItem = (item: ApprovalItem) => {
    setSelected(item);
    setEditTitle(item.title || "");
    const args = item.toolArgs || {};
    const bodyText =
      args.content || args.body || args.notes || args.message || item.description || "";
    setEditBody(String(bodyText));
  };

  const buildUpdatedToolArgs = (item: ApprovalItem) => {
    const args = { ...(item.toolArgs || {}) };
    if (item.toolName === "draft_contract") args.content = editBody;
    else if (item.toolName === "send_client_email") args.body = editBody;
    else if (item.toolName === "draft_invoice" || item.toolName === "draft_quote")
      args.notes = editBody;
    else if (item.toolName === "post_team_channel_update") args.message = editBody;
    else args.content = editBody;
    return args;
  };

  const handleAction = async (status: "pending_approval" | "approved" | "dismissed") => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/agents/approvals/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          title: editTitle.trim() || selected.title,
          toolArgs: buildUpdatedToolArgs(selected),
        }),
      });
      if (!res.ok) {
        Alert.alert("Error", res.error || "Could not update proposal.");
        return;
      }
      setSelected(null);
      await loadAll();
      Alert.alert(
        status === "approved"
          ? "Approved & Executed"
          : status === "dismissed"
          ? "Proposal Dismissed"
          : "Draft Saved",
        status === "approved"
          ? "Your edits were saved and the AI action has been executed."
          : status === "dismissed"
          ? "Removed from the approval queue."
          : "Edits saved to the approval queue."
      );
    } finally {
      setBusy(false);
    }
  };

  // --- Fleet Handlers ---
  const handleToggleAgent = async (ag: WorkspaceAgent) => {
    const isPaused = (ag.status || "active").toLowerCase() === "paused";
    const nextStatus = isPaused ? "active" : "paused";
    const res = await apiFetch(`/api/agents/${ag.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      Alert.alert("Update Failed", res.error || "Could not update agent status.");
      return;
    }
    await loadAll();
  };

  const handleCreateAgent = async () => {
    if (!newAgentName.trim() || !newAgentDesc.trim()) {
      Alert.alert("Required", "Enter an agent name and role/objective.");
      return;
    }
    setCreatingAgent(true);
    try {
      const res = await apiFetch("/api/agents", {
        method: "POST",
        body: JSON.stringify({
          name: newAgentName.trim(),
          role: newAgentRole.trim() || "Custom Specialist",
          description: newAgentDesc.trim(),
        }),
      });
      if (!res.ok) {
        Alert.alert("Create Failed", res.error || "Could not create AI agent.");
        return;
      }
      setAgentModalOpen(false);
      setNewAgentName("");
      setNewAgentRole("");
      setNewAgentDesc("");
      await loadAll();
    } finally {
      setCreatingAgent(false);
    }
  };

  const handleDeleteAgent = (ag: WorkspaceAgent) => {
    Alert.alert(`Delete ${ag.name}?`, "This removes the AI agent from your workspace fleet.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const res = await apiFetch(`/api/agents/${ag.id}`, { method: "DELETE" });
          if (!res.ok) {
            Alert.alert("Delete Failed", res.error || "Could not delete agent.");
            return;
          }
          await loadAll();
        },
      },
    ]);
  };

  // --- Prospects Handlers ---
  const handleDiscoverProspects = async () => {
    if (!scanQuery.trim()) {
      Alert.alert("Enter Query", "e.g. 'solar companies Lusaka Zambia' or a company domain.");
      return;
    }
    setScanning(true);
    try {
      const res = await apiFetch<{
        summary?: string;
        discoveredCount?: number;
        skippedCompetitors?: number;
      }>("/api/prospects/discover", {
        method: "POST",
        body: JSON.stringify({
          query: scanQuery.trim(),
          limit: 3,
          excludeCompetitors: true,
        }),
      });
      if (!res.ok) {
        Alert.alert("Scan Error", res.error || "Could not run prospect discovery.");
        return;
      }
      setScanQuery("");
      await loadAll();
      Alert.alert("Prospect Scan Complete", res.data?.summary || "Discovery finished.");
    } finally {
      setScanning(false);
    }
  };

  const handleDeleteProspect = (p: ProspectItem) => {
    Alert.alert(`Remove ${p.company_name}?`, "Delete this prospect from your pipeline?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const res = await apiFetch(`/api/prospects/${p.id}`, { method: "DELETE" });
          if (!res.ok) {
            Alert.alert("Error", res.error || "Could not delete prospect.");
            return;
          }
          await loadAll();
        },
      },
    ]);
  };

  const handleConvertProspect = async (p: ProspectItem) => {
    const res = await apiFetch("/api/clients", {
      method: "POST",
      body: JSON.stringify({
        name: p.company_name,
        contactName: p.contact_name || "Business Desk",
        email: p.email || undefined,
        phone: p.phone || undefined,
        currency: user?.baseCurrency || "USD",
        prospectId: p.id,
        notes: p.website_url ? `Converted from AI Lead (${p.website_url})` : "Converted from AI Lead",
      }),
    });
    if (!res.ok) {
      Alert.alert("Conversion Failed", res.error || "Could not add prospect to CRM Clients.");
      return;
    }
    await apiFetch(`/api/prospects/${p.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "converted" }),
    }).catch(() => {});
    await Promise.all([loadAll(), triggerSync().catch(() => {})]);
    Alert.alert("Converted to CRM Client", `${p.company_name} is now in your Clients tab.`);
  };

  return (
    <LiquidScreen edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.title} numberOfLines={1}>
              AI Studio &amp; Agents
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              Prompt fleet, approve drafts, view runs &amp; find leads
            </Text>
          </View>
          {tab === "fleet" && isOnline ? (
            <GlassPill
              variant="accent"
              onPress={() => setAgentModalOpen(true)}
              style={styles.addPill}
            >
              <Plus size={14} color={GlassColors.accent} />
              <Text style={styles.addPillText}>Agent</Text>
            </GlassPill>
          ) : null}
        </View>

        <GlassCard radius={999} style={styles.segmentRow}>
          {(
            [
              { id: "queue", label: "Studio", Icon: Sparkles },
              { id: "fleet", label: "Fleet", Icon: Bot },
              { id: "runs", label: "Runs", Icon: History },
              { id: "prospects", label: "Leads", Icon: Radar },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <Pressable
                key={id}
                onPress={() => setTab(id)}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
              >
                <Icon
                  size={12}
                  color={active ? GlassColors.accentDark : GlassColors.textSecondary}
                />
                <Text
                  style={[styles.segmentText, active && styles.segmentTextActive]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </GlassCard>
      </View>

      {!isOnline ? (
        <GlassCard variant="warning" style={styles.offlineBox}>
          <View style={styles.iconOrb}>
            <WifiOff size={24} color={GlassColors.warning} />
          </View>
          <Text style={styles.offlineTitle}>Internet Required for AI Studio</Text>
          <Text style={styles.offlineText}>
            AI agents, run logs, and prospect discovery sync live from doneasap.app. Your POS,
            Clients, and Finance tabs continue working offline.
          </Text>
        </GlassCard>
      ) : tab === "queue" ? (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={loadAll} tintColor={GlassColors.accent} />
          }
          ListHeaderComponent={
            <View style={{ gap: 12, marginBottom: 14 }}>
              <GlassCard variant="accent" radius={22} style={styles.runnerCard}>
                <View style={styles.runnerHeader}>
                  <View style={styles.runnerOrb}>
                    <Bot size={15} color={GlassColors.accent} />
                  </View>
                  <Text style={styles.runnerTitle}>Ask DoneAsap AI Agent</Text>
                </View>

                {agents.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.agentChipsRow}
                  >
                    <Pressable
                      onPress={() => setSelectedAgentId("")}
                      style={[styles.agentChip, !selectedAgentId && styles.agentChipActive]}
                    >
                      <Text
                        style={[
                          styles.agentChipText,
                          !selectedAgentId && styles.agentChipTextActive,
                        ]}
                      >
                        Auto-Route
                      </Text>
                    </Pressable>
                    {agents.map((ag) => {
                      const active = selectedAgentId === ag.id;
                      return (
                        <Pressable
                          key={ag.id}
                          onPress={() => setSelectedAgentId(ag.id)}
                          style={[styles.agentChip, active && styles.agentChipActive]}
                        >
                          <Text
                            style={[styles.agentChipText, active && styles.agentChipTextActive]}
                            numberOfLines={1}
                          >
                            {ag.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                ) : null}

                <GlassInput
                  value={promptText}
                  onChangeText={setPromptText}
                  placeholder="e.g. Draft a SOW for Acme Corp worth $4,500 or check overdue invoices..."
                  multiline
                  style={{ minHeight: 68, textAlignVertical: "top" }}
                />

                <GlassButton onPress={handleRunPrompt} disabled={runningPrompt}>
                  {runningPrompt ? (
                    <>
                      <ActivityIndicator color={GlassColors.accentDark} size="small" />
                      <Text style={styles.approveText}>Running AI Agent...</Text>
                    </>
                  ) : (
                    <>
                      <Send size={14} color={GlassColors.accentDark} />
                      <Text style={styles.approveText}>Run AI Agent</Text>
                    </>
                  )}
                </GlassButton>

                {lastResult ? (
                  <View style={styles.resultBox}>
                    <View style={styles.resultTop}>
                      <Text style={styles.resultLabel}>LATEST AI RESPONSE</Text>
                      <Pressable onPress={() => setLastResult(null)}>
                        <X size={14} color={GlassColors.textMuted} />
                      </Pressable>
                    </View>
                    <Text style={styles.resultText}>{lastResult.text}</Text>
                    {lastResult.queuedApprovals && lastResult.queuedApprovals > 0 ? (
                      <Text style={styles.resultHint}>
                        +{lastResult.queuedApprovals} draft(s) queued below for your approval
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </GlassCard>

              <Text style={styles.sectionLabel}>PENDING APPROVALS ({items.length})</Text>
            </View>
          }
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={GlassColors.accent} style={{ marginTop: 40 }} />
            ) : (
              <GlassCard variant="clear" style={styles.emptyBox}>
                <View style={styles.emptyOrb}>
                  <Sparkles size={22} color={GlassColors.accent} />
                </View>
                <Text style={styles.emptyTitle}>All caught up</Text>
                <Text style={styles.emptyText}>
                  No AI proposals waiting for approval right now. Pull down to refresh.
                </Text>
              </GlassCard>
            )
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => openItem(item)}
              style={({ pressed }) => [pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
            >
              <GlassCard radius={22} interactive style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.agentBadge} numberOfLines={1}>
                    {item.agentName || "AI Agent"}
                  </Text>
                  <Text style={styles.timeText} numberOfLines={1}>
                    {item.timestamp || "Pending"}
                  </Text>
                </View>
                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.cardDesc} numberOfLines={2}>
                  {item.description}
                </Text>
                <View style={styles.reviewPill}>
                  <Eye size={13} color={GlassColors.accent} />
                  <Text style={styles.reviewPillText}>Tap to Review &amp; Edit Draft</Text>
                </View>
              </GlassCard>
            </Pressable>
          )}
        />
      ) : tab === "fleet" ? (
        <FlatList
          data={agents}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={loadAll} tintColor={GlassColors.accent} />
          }
          ListEmptyComponent={
            <GlassCard variant="clear" style={styles.emptyBox}>
              <Text style={styles.emptyText}>No AI agents yet. Tap + Agent to create one.</Text>
            </GlassCard>
          }
          renderItem={({ item }) => {
            const paused = (item.status || "active").toLowerCase() === "paused";
            return (
              <GlassCard radius={20} style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text
                    style={[
                      styles.agentBadge,
                      { color: paused ? GlassColors.warning : GlassColors.success },
                    ]}
                  >
                    {paused ? "PAUSED" : "ACTIVE"}
                  </Text>
                </View>
                {item.role ? <Text style={styles.roleMeta}>{item.role}</Text> : null}
                {item.description ? (
                  <Text style={styles.cardDesc} numberOfLines={2}>
                    {item.description}
                  </Text>
                ) : null}
                <View style={styles.fleetFooter}>
                  <Text style={styles.timeText}>
                    {item.tasks_completed || 0} completed task{(item.tasks_completed || 0) === 1 ? "" : "s"}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Pressable
                      onPress={() => handleToggleAgent(item)}
                      style={styles.miniActionBtn}
                    >
                      {paused ? (
                        <Play size={12} color={GlassColors.success} />
                      ) : (
                        <Pause size={12} color={GlassColors.warning} />
                      )}
                      <Text style={styles.miniActionText}>{paused ? "Resume" : "Pause"}</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleDeleteAgent(item)}
                      style={[styles.miniActionBtn, { borderColor: "rgba(248,113,113,0.35)" }]}
                    >
                      <Trash2 size={12} color={GlassColors.danger} />
                    </Pressable>
                  </View>
                </View>
              </GlassCard>
            );
          }}
        />
      ) : tab === "runs" ? (
        <FlatList
          data={runs}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={loadAll} tintColor={GlassColors.accent} />
          }
          ListHeaderComponent={
            usage ? (
              <GlassCard variant="clear" radius={18} style={styles.usageCard}>
                <Text style={styles.usageTitle}>
                  {usage.runsThisMonth || 0} runs this month · {usage.runsToday || 0} today
                </Text>
                <Text style={styles.usageSub}>
                  Key: {usage.activeKeySource || "platform"}
                  {usage.activeModel ? ` · ${usage.activeModel}` : ""}
                </Text>
              </GlassCard>
            ) : undefined
          }
          ListEmptyComponent={
            <GlassCard variant="clear" style={styles.emptyBox}>
              <Text style={styles.emptyText}>No AI run history recorded yet.</Text>
            </GlassCard>
          }
          renderItem={({ item }) => (
            <GlassCard radius={20} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.agentBadge} numberOfLines={1}>
                  {item.agentName || "AI Agent"}
                </Text>
                <Text style={styles.timeText}>
                  {item.startedAt ? new Date(item.startedAt).toLocaleDateString() : ""}
                </Text>
              </View>
              {item.inputPrompt ? (
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {item.inputPrompt}
                </Text>
              ) : null}
              {item.finalOutput ? (
                <Text style={styles.cardDesc} numberOfLines={4}>
                  {item.finalOutput}
                </Text>
              ) : null}
              {item.modelUsed ? (
                <Text style={styles.timeText}>Model: {item.modelUsed}</Text>
              ) : null}
            </GlassCard>
          )}
        />
      ) : (
        <FlatList
          data={prospects}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={loadAll} tintColor={GlassColors.accent} />
          }
          ListHeaderComponent={
            <GlassCard variant="accent" radius={22} style={[styles.runnerCard, { marginBottom: 12 }]}>
              <View style={styles.runnerHeader}>
                <View style={styles.runnerOrb}>
                  <Radar size={15} color={GlassColors.accent} />
                </View>
                <Text style={styles.runnerTitle}>Find Buyer Leads (Auto-Filters Competitors)</Text>
              </View>
              <Text style={styles.cardDesc}>
                Search target client industries you sell to — competitors are skipped automatically.
              </Text>
              <GlassInput
                value={scanQuery}
                onChangeText={setScanQuery}
                placeholder="e.g. private clinics Lusaka, safari lodges, real estate firms"
              />
              <GlassButton onPress={handleDiscoverProspects} disabled={scanning}>
                {scanning ? (
                  <>
                    <ActivityIndicator color={GlassColors.accentDark} size="small" />
                    <Text style={styles.approveText}>Scanning &amp; Verifying...</Text>
                  </>
                ) : (
                  <>
                    <Radar size={14} color={GlassColors.accentDark} />
                    <Text style={styles.approveText}>Discover Verified Leads</Text>
                  </>
                )}
              </GlassButton>
            </GlassCard>
          }
          ListEmptyComponent={
            <GlassCard variant="clear" style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                No discovered prospects yet. Run a live scan above!
              </Text>
            </GlassCard>
          }
          renderItem={({ item }) => (
            <GlassCard radius={20} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.company_name}
                </Text>
                <Pressable onPress={() => handleDeleteProspect(item)} hitSlop={10}>
                  <Trash2 size={14} color={GlassColors.danger} />
                </Pressable>
              </View>
              {item.email ? (
                <View style={styles.prospectRow}>
                  <Mail size={12} color={item.email_verified ? GlassColors.success : GlassColors.textMuted} />
                  <Text style={styles.cardDesc} numberOfLines={1}>
                    {item.email} {item.email_verified ? "✓ MX" : ""}
                  </Text>
                </View>
              ) : null}
              {item.phone ? (
                <View style={styles.prospectRow}>
                  <Phone size={12} color={item.phone_verified ? GlassColors.success : GlassColors.textMuted} />
                  <Text style={styles.cardDesc} numberOfLines={1}>
                    {item.phone}
                  </Text>
                </View>
              ) : null}
              {item.status !== "converted" ? (
                <Pressable
                  onPress={() => handleConvertProspect(item)}
                  style={[styles.miniActionBtn, { alignSelf: "flex-start", marginTop: 4 }]}
                >
                  <UserPlus size={12} color={GlassColors.accent} />
                  <Text style={[styles.miniActionText, { color: GlassColors.accent }]}>
                    Convert to CRM Client
                  </Text>
                </Pressable>
              ) : (
                <Text style={styles.resultHint}>✓ Converted to CRM Client</Text>
              )}
            </GlassCard>
          )}
        />
      )}

      {/* Approval Review & Edit Modal */}
      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                Review &amp; Edit AI Draft
              </Text>
              <GlassPill onPress={() => setSelected(null)} style={styles.closePill}>
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>
            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={{ gap: 10 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.label}>PROPOSAL TITLE</Text>
              <GlassInput value={editTitle} onChangeText={setEditTitle} />
              <Text style={styles.label}>PREPARED DOCUMENT / MESSAGE</Text>
              <GlassInput
                value={editBody}
                onChangeText={setEditBody}
                multiline
                style={{ minHeight: 160, textAlignVertical: "top" }}
              />
            </ScrollView>

            <GlassGroup spacing={10} style={styles.actionRow}>
              <View style={{ flex: 1 }}>
                <GlassButton
                  variant="secondary"
                  onPress={() => handleAction("pending_approval")}
                  disabled={busy}
                  style={{ paddingVertical: 12 }}
                >
                  <Save size={14} color={GlassColors.text} />
                  <Text style={styles.secondaryText}>Save Edits</Text>
                </GlassButton>
              </View>
              <View style={{ flex: 1 }}>
                <GlassButton
                  variant="danger"
                  onPress={() => handleAction("dismissed")}
                  disabled={busy}
                  style={{ paddingVertical: 12 }}
                >
                  <Trash2 size={14} color={GlassColors.danger} />
                  <Text style={styles.dangerText}>Dismiss</Text>
                </GlassButton>
              </View>
            </GlassGroup>

            <GlassButton onPress={() => handleAction("approved")} disabled={busy}>
              {busy ? (
                <ActivityIndicator color={GlassColors.accentDark} />
              ) : (
                <>
                  <CheckCircle2 size={16} color={GlassColors.accentDark} />
                  <Text style={styles.approveText}>Approve &amp; Execute</Text>
                </>
              )}
            </GlassButton>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>

      {/* Create Custom AI Agent Modal */}
      <Modal
        visible={agentModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!creatingAgent) setAgentModalOpen(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>New Custom AI Agent</Text>
              <GlassPill
                onPress={() => !creatingAgent && setAgentModalOpen(false)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>
            <GlassInput
              value={newAgentName}
              onChangeText={setNewAgentName}
              placeholder="Agent Name (e.g. Lusaka Sales Closer) *"
            />
            <GlassInput
              value={newAgentRole}
              onChangeText={setNewAgentRole}
              placeholder="Role (e.g. Outbound B2B Specialist)"
            />
            <GlassInput
              value={newAgentDesc}
              onChangeText={setNewAgentDesc}
              placeholder="Objective & instructions *"
              multiline
              style={{ minHeight: 84, textAlignVertical: "top" }}
            />
            <GlassButton onPress={handleCreateAgent} disabled={creatingAgent}>
              {creatingAgent ? (
                <ActivityIndicator color={GlassColors.accentDark} />
              ) : (
                <Text style={styles.approveText}>Create AI Agent</Text>
              )}
            </GlassButton>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, gap: 10 },
  headerTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  title: { color: GlassColors.text, fontSize: 23, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 12, marginTop: 2 },
  addPill: { paddingHorizontal: 12, paddingVertical: 8 },
  addPillText: { color: GlassColors.accent, fontSize: 12, fontWeight: "800" },
  segmentRow: { flexDirection: "row", padding: 4, gap: 4 },
  segmentBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 5,
    borderRadius: 999,
  },
  segmentBtnActive: { backgroundColor: GlassColors.accent },
  segmentText: { color: GlassColors.textSecondary, fontSize: 11, fontWeight: "700", flexShrink: 1 },
  segmentTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  list: { paddingHorizontal: 16 },
  offlineBox: {
    marginHorizontal: 16,
    padding: 24,
    alignItems: "center",
    gap: 10,
  },
  iconOrb: {
    width: 48,
    height: 48,
    borderRadius: 999,
    backgroundColor: "rgba(251, 191, 36, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.36)",
    alignItems: "center",
    justifyContent: "center",
  },
  offlineTitle: { color: GlassColors.warning, fontSize: 16, fontWeight: "800" },
  offlineText: { color: GlassColors.textSecondary, fontSize: 13, textAlign: "center", lineHeight: 19 },
  emptyBox: {
    padding: 24,
    alignItems: "center",
    gap: 10,
    marginTop: 8,
  },
  emptyOrb: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: "rgba(250, 204, 21, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: { color: GlassColors.text, fontSize: 16, fontWeight: "800" },
  emptyText: { color: GlassColors.textSecondary, fontSize: 13, textAlign: "center", lineHeight: 19 },
  card: {
    padding: 15,
    marginBottom: 10,
    gap: 6,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  agentBadge: {
    color: GlassColors.accent,
    fontSize: 10.5,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.7,
    flexShrink: 1,
  },
  timeText: { color: GlassColors.textMuted, fontSize: 11, flexShrink: 0 },
  cardTitle: { color: GlassColors.text, fontSize: 15, fontWeight: "700", flex: 1 },
  roleMeta: { color: GlassColors.accent, fontSize: 11.5, fontWeight: "700" },
  cardDesc: { color: GlassColors.textSecondary, fontSize: 12.5, lineHeight: 18 },
  reviewPill: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  reviewPillText: { color: GlassColors.accent, fontSize: 12, fontWeight: "700" },
  fleetFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  miniActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
  },
  miniActionText: { color: GlassColors.text, fontSize: 11, fontWeight: "700" },
  usageCard: { padding: 14, marginBottom: 10, gap: 3 },
  usageTitle: { color: GlassColors.text, fontSize: 13.5, fontWeight: "800" },
  usageSub: { color: GlassColors.textMuted, fontSize: 11.5 },
  prospectRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(3, 5, 12, 0.72)",
    justifyContent: "flex-end",
  },
  modalScroll: { flexShrink: 1 },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  modalTitle: { color: GlassColors.text, fontSize: 18, fontWeight: "800", flex: 1 },
  closePill: { width: 32, height: 32, paddingHorizontal: 0, paddingVertical: 0 },
  label: { color: GlassColors.textMuted, fontSize: 10.5, fontWeight: "700", letterSpacing: 0.9 },
  actionRow: { flexDirection: "row", gap: 10 },
  secondaryText: { color: GlassColors.text, fontSize: 13, fontWeight: "700" },
  dangerText: { color: GlassColors.danger, fontSize: 13, fontWeight: "700" },
  approveText: { color: GlassColors.accentDark, fontSize: 14.5, fontWeight: "800" },
  runnerCard: { padding: 15, gap: 10 },
  runnerHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  runnerOrb: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: "rgba(250, 204, 21, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.34)",
    alignItems: "center",
    justifyContent: "center",
  },
  runnerTitle: { color: GlassColors.text, fontSize: 14.5, fontWeight: "800" },
  agentChipsRow: { gap: 6, paddingVertical: 2 },
  agentChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  agentChipActive: { backgroundColor: GlassColors.accent, borderColor: GlassColors.accent },
  agentChipText: { color: GlassColors.textSecondary, fontSize: 11.5, fontWeight: "700" },
  agentChipTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  resultBox: {
    backgroundColor: "rgba(8, 12, 24, 0.55)",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    gap: 6,
  },
  resultTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  resultLabel: { color: GlassColors.accent, fontSize: 10, fontWeight: "800", letterSpacing: 0.8 },
  resultText: { color: GlassColors.text, fontSize: 12.5, lineHeight: 18 },
  resultHint: { color: GlassColors.success, fontSize: 11.5, fontWeight: "700" },
  sectionLabel: {
    color: GlassColors.textMuted,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.9,
    paddingHorizontal: 4,
  },
});
