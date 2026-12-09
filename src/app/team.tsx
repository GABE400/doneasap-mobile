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
import { useRouter } from "expo-router";
import {
  Hash,
  MessageSquare,
  Users,
  Send,
  Plus,
  UserPlus,
  X,
  WifiOff,
  Sparkles,
} from "lucide-react-native";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  GlassPill,
  GlassSheet,
  LiquidScreen,
} from "@/components/liquid-glass";

interface Channel {
  id: string;
  name: string;
  description?: string;
}

interface ChatMessage {
  id: string;
  sender: {
    name: string;
    role?: string;
    avatar: string;
    isAi?: boolean;
  };
  timestamp: string;
  content: string;
}

interface TeamMember {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  roleLabel?: string;
  avatar: string;
  isOwner?: boolean;
}

interface PendingInvite {
  id: string;
  email: string;
  role: string;
}

const INVITE_ROLES = [
  { id: "staff", label: "Staff" },
  { id: "marketer", label: "Marketer" },
  { id: "manager", label: "Manager" },
] as const;

export default function TeamScreen() {
  const router = useRouter();
  const { isOnline } = useAuth();
  const [tab, setTab] = useState<"chat" | "members">("chat");

  const [channels, setChannels] = useState<Channel[]>([]);
  const [activeChannel, setActiveChannel] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [invitations, setInvitations] = useState<PendingInvite[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draftMsg, setDraftMsg] = useState("");
  const [sending, setSending] = useState(false);

  // Create Channel Modal
  const [channelModalOpen, setChannelModalOpen] = useState(false);
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelDesc, setNewChannelDesc] = useState("");
  const [creatingChannel, setCreatingChannel] = useState(false);

  // Invite Teammate Modal
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"staff" | "marketer" | "manager">("staff");
  const [inviting, setInviting] = useState(false);

  const loadChannelsAndMembers = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [chRes, memRes] = await Promise.all([
        apiFetch<{ channels?: Channel[] }>("/api/team/channels"),
        apiFetch<{ members?: TeamMember[]; invitations?: PendingInvite[] }>("/api/team/members"),
      ]);
      if (chRes.ok && Array.isArray(chRes.data?.channels)) {
        const list = chRes.data.channels;
        setChannels(list);
        setActiveChannel((prev) => prev || list[0]?.name || "");
      }
      if (memRes.ok && memRes.data) {
        setMembers(Array.isArray(memRes.data.members) ? memRes.data.members : []);
        setInvitations(Array.isArray(memRes.data.invitations) ? memRes.data.invitations : []);
      }
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  const loadMessages = useCallback(
    async (channelName: string) => {
      if (!isOnline || !channelName) return;
      setLoadingMsgs(true);
      try {
        const res = await apiFetch<{ messages?: ChatMessage[] }>(
          `/api/team/messages?channel=${encodeURIComponent(channelName)}`
        );
        if (res.ok && Array.isArray(res.data?.messages)) {
          setMessages(res.data.messages);
        }
      } finally {
        setLoadingMsgs(false);
      }
    },
    [isOnline]
  );

  useEffect(() => {
    loadChannelsAndMembers();
  }, [loadChannelsAndMembers]);

  useEffect(() => {
    if (activeChannel) {
      loadMessages(activeChannel);
    }
  }, [activeChannel, loadMessages]);

  const handleSendMessage = async () => {
    if (!draftMsg.trim() || !activeChannel) return;
    setSending(true);
    try {
      const res = await apiFetch("/api/team/messages", {
        method: "POST",
        body: JSON.stringify({
          channel: activeChannel,
          content: draftMsg.trim(),
        }),
      });
      if (!res.ok) {
        Alert.alert("Send Failed", res.error || "Could not post message.");
        return;
      }
      setDraftMsg("");
      await loadMessages(activeChannel);
    } finally {
      setSending(false);
    }
  };

  const handleCreateChannel = async () => {
    if (!newChannelName.trim()) {
      Alert.alert("Channel Name Required", "Enter a short channel name (e.g. sales-updates).");
      return;
    }
    setCreatingChannel(true);
    try {
      const res = await apiFetch<{ channel?: Channel }>("/api/team/channels", {
        method: "POST",
        body: JSON.stringify({
          name: newChannelName.trim(),
          description: newChannelDesc.trim(),
        }),
      });
      if (!res.ok) {
        Alert.alert("Error", res.error || "Could not create channel.");
        return;
      }
      setChannelModalOpen(false);
      setNewChannelName("");
      setNewChannelDesc("");
      await loadChannelsAndMembers();
      if (res.data?.channel?.name) {
        setActiveChannel(res.data.channel.name);
      }
    } finally {
      setCreatingChannel(false);
    }
  };

  const handleInviteMember = async () => {
    if (!inviteEmail.trim() || !inviteEmail.includes("@")) {
      Alert.alert("Invalid Email", "Enter a valid teammate email address.");
      return;
    }
    setInviting(true);
    try {
      const res = await apiFetch("/api/team/invite", {
        method: "POST",
        body: JSON.stringify({
          email: inviteEmail.trim(),
          role: inviteRole,
        }),
      });
      if (!res.ok) {
        Alert.alert("Invite Failed", res.error || "Could not send invite.");
        return;
      }
      setInviteModalOpen(false);
      setInviteEmail("");
      await loadChannelsAndMembers();
      Alert.alert("Invitation Sent", `Invited ${inviteEmail.trim()} as ${inviteRole}.`);
    } finally {
      setInviting(false);
    }
  };

  return (
    <LiquidScreen edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <View style={styles.header}>
          <View style={styles.topRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title} numberOfLines={1}>
                Team &amp; Collaborations
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                Channels, AI-assisted chat &amp; workspace roster
              </Text>
            </View>
            <GlassPill onPress={() => router.back()} style={styles.closePill}>
              <X size={16} color={GlassColors.text} />
            </GlassPill>
          </View>

          <GlassCard radius={999} style={styles.segmentRow}>
            <Pressable
              onPress={() => setTab("chat")}
              style={[styles.segmentBtn, tab === "chat" && styles.segmentBtnActive]}
            >
              <MessageSquare
                size={13}
                color={tab === "chat" ? GlassColors.accentDark : GlassColors.textSecondary}
              />
              <Text style={[styles.segmentText, tab === "chat" && styles.segmentTextActive]}>
                Channels ({channels.length})
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setTab("members")}
              style={[styles.segmentBtn, tab === "members" && styles.segmentBtnActive]}
            >
              <Users
                size={13}
                color={tab === "members" ? GlassColors.accentDark : GlassColors.textSecondary}
              />
              <Text style={[styles.segmentText, tab === "members" && styles.segmentTextActive]}>
                Members ({members.length})
              </Text>
            </Pressable>
          </GlassCard>
        </View>

        {!isOnline ? (
          <GlassCard variant="warning" style={styles.offlineBox}>
            <WifiOff size={22} color={GlassColors.warning} />
            <Text style={styles.offlineTitle}>Internet Required</Text>
            <Text style={styles.offlineText}>
              Reconnect to chat in team channels and manage workspace members.
            </Text>
          </GlassCard>
        ) : tab === "chat" ? (
          <View style={{ flex: 1 }}>
            {/* Channel Selector Bar */}
            <View style={styles.channelBarWrap}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.channelBar}
              >
                {channels.map((ch) => {
                  const active = activeChannel === ch.name;
                  return (
                    <Pressable
                      key={ch.id}
                      onPress={() => setActiveChannel(ch.name)}
                      style={[styles.chChip, active && styles.chChipActive]}
                    >
                      <Hash
                        size={12}
                        color={active ? GlassColors.accentDark : GlassColors.textSecondary}
                      />
                      <Text style={[styles.chChipText, active && styles.chChipTextActive]}>
                        {ch.name}
                      </Text>
                    </Pressable>
                  );
                })}
                <Pressable onPress={() => setChannelModalOpen(true)} style={styles.addChChip}>
                  <Plus size={12} color={GlassColors.accent} />
                  <Text style={styles.addChText}>New Channel</Text>
                </Pressable>
              </ScrollView>
            </View>

            {/* Messages List */}
            <FlatList
              data={messages}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.msgList}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={loading || loadingMsgs}
                  onRefresh={() => {
                    if (activeChannel) loadMessages(activeChannel);
                  }}
                  tintColor={GlassColors.accent}
                />
              }
              ListEmptyComponent={
                loading || loadingMsgs ? (
                  <ActivityIndicator color={GlassColors.accent} style={{ marginTop: 36 }} />
                ) : (
                  <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
                    <Text style={styles.emptyText}>
                      No messages in #{activeChannel || "general"} yet. Say hello or @mention AI!
                    </Text>
                  </GlassCard>
                )
              }
              renderItem={({ item }) => (
                <GlassCard
                  radius={18}
                  variant={item.sender?.isAi ? "accent" : "regular"}
                  style={styles.msgCard}
                >
                  <View style={styles.msgTop}>
                    <View style={styles.senderRow}>
                      <View
                        style={[
                          styles.avatarOrb,
                          item.sender?.isAi && {
                            backgroundColor: "rgba(250, 204, 21, 0.22)",
                            borderColor: "rgba(250, 204, 21, 0.5)",
                          },
                        ]}
                      >
                        {item.sender?.isAi ? (
                          <Sparkles size={11} color={GlassColors.accent} />
                        ) : (
                          <Text style={styles.avatarText}>{item.sender?.avatar || "TM"}</Text>
                        )}
                      </View>
                      <Text style={styles.senderName} numberOfLines={1}>
                        {item.sender?.name || "Teammate"}
                      </Text>
                    </View>
                    <Text style={styles.msgTime}>{item.timestamp}</Text>
                  </View>
                  <Text style={styles.msgBody}>{item.content}</Text>
                </GlassCard>
              )}
            />

            {/* Composer */}
            <View style={styles.composerRow}>
              <View style={{ flex: 1 }}>
                <GlassInput
                  value={draftMsg}
                  onChangeText={setDraftMsg}
                  placeholder={`Message #${activeChannel || "channel"}...`}
                  onSubmitEditing={handleSendMessage}
                  returnKeyType="send"
                />
              </View>
              <Pressable
                onPress={handleSendMessage}
                disabled={sending || !draftMsg.trim()}
                style={({ pressed }) => [
                  styles.sendBtn,
                  (pressed || sending || !draftMsg.trim()) && { opacity: 0.6 },
                ]}
              >
                {sending ? (
                  <ActivityIndicator size="small" color={GlassColors.accentDark} />
                ) : (
                  <Send size={16} color={GlassColors.accentDark} />
                )}
              </Pressable>
            </View>
          </View>
        ) : (
          <FlatList
            data={members}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.memberList}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={loading}
                onRefresh={loadChannelsAndMembers}
                tintColor={GlassColors.accent}
              />
            }
            ListHeaderComponent={
              <View style={{ gap: 10, marginBottom: 12 }}>
                <GlassButton onPress={() => setInviteModalOpen(true)}>
                  <UserPlus size={15} color={GlassColors.accentDark} />
                  <Text style={styles.primaryBtnText}>Invite Team Member</Text>
                </GlassButton>
                {invitations.length > 0 ? (
                  <GlassCard variant="clear" radius={18} style={{ padding: 14, gap: 6 }}>
                    <Text style={styles.sectionLabel}>
                      PENDING INVITES ({invitations.length})
                    </Text>
                    {invitations.map((inv) => (
                      <Text key={inv.id} style={styles.inviteLine}>
                        • {inv.email} ({inv.role})
                      </Text>
                    ))}
                  </GlassCard>
                ) : null}
              </View>
            }
            renderItem={({ item }) => (
              <GlassCard radius={20} style={styles.memberCard}>
                <View style={styles.memberAvatar}>
                  <Text style={styles.memberAvatarText}>{item.avatar}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.memberName} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.memberEmail} numberOfLines={1}>
                    {item.email}
                  </Text>
                </View>
                <View style={styles.rolePill}>
                  <Text style={styles.roleText}>
                    {(item.roleLabel || item.role || "Member").toUpperCase()}
                  </Text>
                </View>
              </GlassCard>
            )}
          />
        )}

        {/* New Channel Modal */}
        <Modal
          visible={channelModalOpen}
          transparent
          animationType="slide"
          onRequestClose={() => {
            if (!creatingChannel) setChannelModalOpen(false);
          }}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={styles.modalBackdrop}
          >
            <GlassSheet>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Create Channel</Text>
                <GlassPill
                  onPress={() => !creatingChannel && setChannelModalOpen(false)}
                  style={styles.closePill}
                >
                  <X size={16} color={GlassColors.text} />
                </GlassPill>
              </View>
              <GlassInput
                value={newChannelName}
                onChangeText={setNewChannelName}
                placeholder="Channel name (e.g. client-ops)"
                autoCapitalize="none"
              />
              <GlassInput
                value={newChannelDesc}
                onChangeText={setNewChannelDesc}
                placeholder="Topic / description (optional)"
              />
              <GlassButton onPress={handleCreateChannel} disabled={creatingChannel}>
                {creatingChannel ? (
                  <ActivityIndicator color={GlassColors.accentDark} />
                ) : (
                  <Text style={styles.primaryBtnText}>Create Channel</Text>
                )}
              </GlassButton>
            </GlassSheet>
          </KeyboardAvoidingView>
        </Modal>

        {/* Invite Member Modal */}
        <Modal
          visible={inviteModalOpen}
          transparent
          animationType="slide"
          onRequestClose={() => {
            if (!inviting) setInviteModalOpen(false);
          }}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={styles.modalBackdrop}
          >
            <GlassSheet>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Invite Teammate</Text>
                <GlassPill
                  onPress={() => !inviting && setInviteModalOpen(false)}
                  style={styles.closePill}
                >
                  <X size={16} color={GlassColors.text} />
                </GlassPill>
              </View>
              <GlassInput
                value={inviteEmail}
                onChangeText={setInviteEmail}
                placeholder="Work email *"
                keyboardType="email-address"
                autoCapitalize="none"
              />
              <View style={styles.roleSelectRow}>
                {INVITE_ROLES.map((r) => {
                  const active = inviteRole === r.id;
                  return (
                    <Pressable
                      key={r.id}
                      onPress={() => setInviteRole(r.id)}
                      style={[styles.chChip, active && styles.chChipActive]}
                    >
                      <Text style={[styles.chChipText, active && styles.chChipTextActive]}>
                        {r.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <GlassButton onPress={handleInviteMember} disabled={inviting}>
                {inviting ? (
                  <ActivityIndicator color={GlassColors.accentDark} />
                ) : (
                  <Text style={styles.primaryBtnText}>Send Invitation</Text>
                )}
              </GlassButton>
            </GlassSheet>
          </KeyboardAvoidingView>
        </Modal>
      </KeyboardAvoidingView>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10, gap: 12 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  title: { color: GlassColors.text, fontSize: 23, fontWeight: "800", letterSpacing: -0.4 },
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
  offlineBox: { marginHorizontal: 16, padding: 22, alignItems: "center", gap: 8 },
  offlineTitle: { color: GlassColors.warning, fontSize: 15, fontWeight: "800" },
  offlineText: { color: GlassColors.textSecondary, fontSize: 12.5, textAlign: "center", lineHeight: 18 },
  channelBarWrap: { paddingBottom: 8 },
  channelBar: { paddingHorizontal: 16, gap: 7 },
  chChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  chChipActive: { backgroundColor: GlassColors.accent, borderColor: GlassColors.accent },
  chChipText: { color: GlassColors.textSecondary, fontSize: 12, fontWeight: "700" },
  chChipTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  addChChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.35)",
    backgroundColor: "rgba(250, 204, 21, 0.1)",
  },
  addChText: { color: GlassColors.accent, fontSize: 12, fontWeight: "700" },
  msgList: { paddingHorizontal: 16, paddingBottom: 12 },
  emptyBox: { padding: 20 },
  emptyText: { color: GlassColors.textSecondary, fontSize: 13 },
  msgCard: { padding: 13, marginBottom: 8, gap: 6 },
  msgTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  senderRow: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  avatarOrb: {
    width: 24,
    height: 24,
    borderRadius: 999,
    backgroundColor: "rgba(56, 189, 248, 0.18)",
    borderWidth: 1,
    borderColor: "rgba(56, 189, 248, 0.36)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: GlassColors.sky, fontSize: 9.5, fontWeight: "800" },
  senderName: { color: GlassColors.text, fontSize: 13.5, fontWeight: "700", flex: 1 },
  msgTime: { color: GlassColors.textMuted, fontSize: 10.5 },
  msgBody: { color: GlassColors.textSecondary, fontSize: 13, lineHeight: 19 },
  composerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: GlassColors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  memberList: { paddingHorizontal: 16, paddingBottom: 32 },
  primaryBtnText: { color: GlassColors.accentDark, fontSize: 14.5, fontWeight: "800" },
  sectionLabel: { color: GlassColors.textMuted, fontSize: 10.5, fontWeight: "800", letterSpacing: 0.8 },
  inviteLine: { color: GlassColors.textSecondary, fontSize: 12.5 },
  memberCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    marginBottom: 9,
  },
  memberAvatar: {
    width: 38,
    height: 38,
    borderRadius: 999,
    backgroundColor: "rgba(167, 139, 250, 0.18)",
    borderWidth: 1,
    borderColor: "rgba(167, 139, 250, 0.36)",
    alignItems: "center",
    justifyContent: "center",
  },
  memberAvatarText: { color: GlassColors.violet, fontSize: 13, fontWeight: "800" },
  memberName: { color: GlassColors.text, fontSize: 14.5, fontWeight: "700" },
  memberEmail: { color: GlassColors.textMuted, fontSize: 11.5, marginTop: 2 },
  rolePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(250, 204, 21, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.3)",
  },
  roleText: { color: GlassColors.accent, fontSize: 10, fontWeight: "800" },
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
  roleSelectRow: { flexDirection: "row", gap: 8 },
});
