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
  FolderKanban,
  Plus,
  X,
  WifiOff,
  CheckCircle2,
  Circle,
  Clock,
  Trash2,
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

interface ProjectItem {
  id: string;
  name: string;
  client?: string;
  status?: string;
  budget?: string | number;
  currency?: string;
  deadline?: string;
  progress?: number;
  description?: string;
  tasksCount?: { total: number; done: number };
}

interface ProjectTask {
  id: string;
  projectId: string;
  title: string;
  priority: string;
  status: string;
  dueDate?: string;
  assignee?: { name?: string };
}

interface TeamMemberOption {
  userId: string;
  name: string;
  email?: string;
  role?: string;
}

const NEXT_STATUS: Record<string, string> = {
  backlog: "in_progress",
  todo: "in_progress",
  in_progress: "review",
  review: "done",
  done: "backlog",
};

export default function ProjectsScreen() {
  const router = useRouter();
  const { user, isOnline } = useAuth();
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);

  // Create Project Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [projName, setProjName] = useState("");
  const [projClient, setProjClient] = useState("");
  const [projBudget, setProjBudget] = useState("");
  const [projDeadline, setProjDeadline] = useState("");
  const [creatingProject, setCreatingProject] = useState(false);

  // Selected Project & Tasks Sheet
  const [selectedProject, setSelectedProject] = useState<ProjectItem | null>(null);
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [teamMembers, setTeamMembers] = useState<TeamMemberOption[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState<"low" | "medium" | "high">("medium");
  const [newTaskAssigneeId, setNewTaskAssigneeId] = useState<string | null>(null);
  const [addingTask, setAddingTask] = useState(false);

  const loadProjects = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [projRes, teamRes] = await Promise.all([
        apiFetch<{ projects?: ProjectItem[]; canManage?: boolean }>("/api/projects"),
        apiFetch<{ members?: Array<{ user_id?: string; userId?: string; id?: string; name?: string; email?: string; role?: string }> }>("/api/team"),
      ]);
      if (projRes.ok && projRes.data) {
        setProjects(Array.isArray(projRes.data.projects) ? projRes.data.projects : []);
        setCanManage(Boolean(projRes.data.canManage));
      }
      if (teamRes.ok && Array.isArray(teamRes.data?.members)) {
        const opts: TeamMemberOption[] = teamRes.data.members
          .map((m) => ({
            userId: String(m.userId || m.user_id || m.id || ""),
            name: String(m.name || m.email || "Teammate"),
            email: m.email,
            role: m.role,
          }))
          .filter((m) => Boolean(m.userId));
        setTeamMembers(opts);
      }
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  const loadTasks = useCallback(async (projectId: string) => {
    setLoadingTasks(true);
    try {
      const res = await apiFetch<{ tasks?: ProjectTask[] }>(`/api/projects/${projectId}/tasks`);
      if (res.ok && Array.isArray(res.data?.tasks)) {
        setTasks(res.data.tasks);
      }
    } finally {
      setLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const openProject = (proj: ProjectItem) => {
    setSelectedProject(proj);
    setTasks([]);
    loadTasks(proj.id);
  };

  const handleCreateProject = async () => {
    if (!projName.trim()) {
      Alert.alert("Project Name Required", "Enter a name for this project.");
      return;
    }
    setCreatingProject(true);
    try {
      const res = await apiFetch("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          name: projName.trim(),
          client: projClient.trim() || "Internal",
          budget: projBudget.trim() || "0",
          currency: user?.baseCurrency || "USD",
          deadline: projDeadline.trim() || "Flexible",
        }),
      });
      if (!res.ok) {
        Alert.alert("Create Failed", res.error || "Could not create project.");
        return;
      }
      setCreateOpen(false);
      setProjName("");
      setProjClient("");
      setProjBudget("");
      setProjDeadline("");
      await loadProjects();
    } finally {
      setCreatingProject(false);
    }
  };

  const handleAddTask = async () => {
    if (!selectedProject || !newTaskTitle.trim()) return;
    setAddingTask(true);
    try {
      const res = await apiFetch(`/api/projects/${selectedProject.id}/tasks`, {
        method: "POST",
        body: JSON.stringify({
          title: newTaskTitle.trim(),
          priority: newTaskPriority,
          status: "backlog",
          ...(newTaskAssigneeId ? { assigneeUserId: newTaskAssigneeId } : {}),
        }),
      });
      if (!res.ok) {
        Alert.alert("Add Task Failed", res.error || "Could not create task.");
        return;
      }
      setNewTaskTitle("");
      setNewTaskAssigneeId(null);
      await Promise.all([loadTasks(selectedProject.id), loadProjects()]);
    } finally {
      setAddingTask(false);
    }
  };

  const handleCycleTaskStatus = async (task: ProjectTask) => {
    if (!selectedProject) return;
    const nextStatus = NEXT_STATUS[task.status] || "done";
    // Optimistic update
    setTasks((prev) => prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)));
    const res = await apiFetch(`/api/projects/${selectedProject.id}/tasks/${task.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      Alert.alert("Update Failed", res.error || "Could not update task status.");
      await loadTasks(selectedProject.id);
      return;
    }
    loadProjects().catch(() => {});
  };

  const handleDeleteTask = (task: ProjectTask) => {
    if (!selectedProject) return;
    Alert.alert(`Delete task "${task.title}"?`, "This permanently removes the task.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const res = await apiFetch(`/api/projects/${selectedProject.id}/tasks/${task.id}`, {
            method: "DELETE",
          });
          if (!res.ok) {
            Alert.alert("Delete Failed", res.error || "Could not delete task.");
            return;
          }
          await Promise.all([loadTasks(selectedProject.id), loadProjects()]);
        },
      },
    ]);
  };

  const handleDeleteProject = () => {
    if (!selectedProject) return;
    Alert.alert(
      `Delete project "${selectedProject.name}"?`,
      "This permanently removes the project and all of its tasks.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const res = await apiFetch(`/api/projects/${selectedProject.id}`, {
              method: "DELETE",
            });
            if (!res.ok) {
              Alert.alert("Delete Failed", res.error || "Could not delete project.");
              return;
            }
            setSelectedProject(null);
            await loadProjects();
          },
        },
      ]
    );
  };

  const statusColor = (status: string) => {
    if (status === "done") return GlassColors.success;
    if (status === "in_progress") return GlassColors.sky;
    if (status === "review") return GlassColors.accent;
    return GlassColors.textMuted;
  };

  return (
    <LiquidScreen edges={["top", "bottom"]}>
      <View style={styles.header}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title} numberOfLines={1}>
            Projects &amp; Tasks
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            Track deliverables, progress &amp; task completion
          </Text>
        </View>
        <View style={styles.headerActions}>
          {canManage ? (
            <GlassPill variant="accent" onPress={() => setCreateOpen(true)} style={styles.addPill}>
              <Plus size={14} color={GlassColors.accent} />
              <Text style={styles.addText}>New</Text>
            </GlassPill>
          ) : null}
          <GlassPill onPress={() => router.back()} style={styles.closePill}>
            <X size={16} color={GlassColors.text} />
          </GlassPill>
        </View>
      </View>

      {!isOnline ? (
        <GlassCard variant="warning" style={styles.offlineBox}>
          <WifiOff size={22} color={GlassColors.warning} />
          <Text style={styles.offlineTitle}>Internet Required</Text>
          <Text style={styles.offlineText}>
            Reconnect to view and update workspace projects and tasks.
          </Text>
        </GlassCard>
      ) : (
        <FlatList
          data={projects}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={loadProjects}
              tintColor={GlassColors.accent}
            />
          }
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={GlassColors.accent} style={{ marginTop: 40 }} />
            ) : (
              <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  No projects yet. {canManage ? "Tap New to create your first project." : ""}
                </Text>
              </GlassCard>
            )
          }
          renderItem={({ item }) => {
            const done = item.tasksCount?.done ?? 0;
            const total = item.tasksCount?.total ?? 0;
            const pct = total > 0 ? Math.round((done / total) * 100) : item.progress || 0;
            return (
              <Pressable
                onPress={() => openProject(item)}
                style={({ pressed }) => [pressed && { opacity: 0.85 }]}
              >
                <GlassCard radius={22} interactive style={styles.projCard}>
                  <View style={styles.projTop}>
                    <View style={styles.projOrb}>
                      <FolderKanban size={15} color={GlassColors.accent} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.projName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.projClient} numberOfLines={1}>
                        {item.client || "Internal"} · {item.deadline || "Active"}
                      </Text>
                    </View>
                    <Text style={styles.pctText}>{pct}%</Text>
                  </View>

                  <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${Math.min(100, pct)}%` }]} />
                  </View>

                  <View style={styles.projMetaRow}>
                    <Text style={styles.projMeta}>
                      {done}/{total} tasks done
                    </Text>
                    <Text style={styles.tapHint}>Tap to open tasks →</Text>
                  </View>
                </GlassCard>
              </Pressable>
            );
          }}
        />
      )}

      {/* Create Project Modal */}
      <Modal
        visible={createOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!creatingProject) setCreateOpen(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>New Project</Text>
              <GlassPill
                onPress={() => !creatingProject && setCreateOpen(false)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>
            <GlassInput value={projName} onChangeText={setProjName} placeholder="Project Name *" />
            <GlassInput
              value={projClient}
              onChangeText={setProjClient}
              placeholder="Client Name (optional)"
            />
            <GlassInput
              value={projBudget}
              onChangeText={setProjBudget}
              placeholder={`Budget (${user?.baseCurrency || "USD"})`}
              keyboardType="decimal-pad"
            />
            <GlassInput
              value={projDeadline}
              onChangeText={setProjDeadline}
              placeholder="Deadline (e.g. Dec 2026)"
            />
            <GlassButton onPress={handleCreateProject} disabled={creatingProject}>
              {creatingProject ? (
                <ActivityIndicator color={GlassColors.accentDark} />
              ) : (
                <Text style={styles.primaryBtnText}>Create Project</Text>
              )}
            </GlassButton>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>

      {/* Project Tasks Modal */}
      <Modal
        visible={Boolean(selectedProject)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedProject(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.modalTitle} numberOfLines={1}>
                  {selectedProject?.name}
                </Text>
                <Text style={styles.modalSub} numberOfLines={1}>
                  Tap a task to cycle status (Backlog → In Progress → Review → Done)
                </Text>
              </View>
              <GlassPill onPress={() => setSelectedProject(null)} style={styles.closePill}>
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            <ScrollView
              style={{ maxHeight: 340 }}
              contentContainerStyle={{ gap: 8 }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {loadingTasks ? (
                <ActivityIndicator color={GlassColors.accent} style={{ marginVertical: 24 }} />
              ) : tasks.length === 0 ? (
                <Text style={styles.emptyText}>No tasks in this project yet.</Text>
              ) : (
                tasks.map((task) => {
                  const isDone = task.status === "done";
                  return (
                    <Pressable
                      key={task.id}
                      onPress={() => handleCycleTaskStatus(task)}
                      style={({ pressed }) => [pressed && { opacity: 0.8 }]}
                    >
                      <GlassCard radius={16} style={styles.taskCard}>
                        {isDone ? (
                          <CheckCircle2 size={18} color={GlassColors.success} />
                        ) : task.status === "in_progress" ? (
                          <Clock size={18} color={GlassColors.sky} />
                        ) : (
                          <Circle size={18} color={GlassColors.textMuted} />
                        )}
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            style={[
                              styles.taskTitle,
                              isDone && { textDecorationLine: "line-through", opacity: 0.65 },
                            ]}
                          >
                            {task.title}
                          </Text>
                          <Text style={styles.taskSub}>
                            <Text style={{ color: statusColor(task.status), fontWeight: "700" }}>
                              {task.status.replace("_", " ").toUpperCase()}
                            </Text>
                            {" · "}
                            {task.priority.toUpperCase()}
                            {task.assignee?.name ? ` · ${task.assignee.name}` : ""}
                          </Text>
                        </View>
                        {canManage ? (
                          <Pressable
                            onPress={() => handleDeleteTask(task)}
                            hitSlop={10}
                            style={{ padding: 4 }}
                          >
                            <Trash2 size={14} color={GlassColors.danger} />
                          </Pressable>
                        ) : null}
                      </GlassCard>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>

            {canManage ? (
              <View style={{ gap: 8, marginTop: 4 }}>
                <View style={styles.priorityRow}>
                  {(["low", "medium", "high"] as const).map((p) => (
                    <Pressable
                      key={p}
                      onPress={() => setNewTaskPriority(p)}
                      style={[
                        styles.prioChip,
                        newTaskPriority === p && styles.prioChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.prioText,
                          newTaskPriority === p && styles.prioTextActive,
                        ]}
                      >
                        {p.toUpperCase()}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {teamMembers.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6 }}
                  >
                    <Pressable
                      onPress={() => setNewTaskAssigneeId(null)}
                      style={[
                        styles.prioChip,
                        !newTaskAssigneeId && styles.prioChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.prioText,
                          !newTaskAssigneeId && styles.prioTextActive,
                        ]}
                      >
                        UNASSIGNED
                      </Text>
                    </Pressable>
                    {teamMembers.map((member) => {
                      const selected = newTaskAssigneeId === member.userId;
                      return (
                        <Pressable
                          key={member.userId}
                          onPress={() => setNewTaskAssigneeId(member.userId)}
                          style={[
                            styles.prioChip,
                            selected && styles.prioChipActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.prioText,
                              selected && styles.prioTextActive,
                            ]}
                            numberOfLines={1}
                          >
                            {member.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                ) : null}
                <View style={styles.addTaskRow}>
                  <View style={{ flex: 1 }}>
                    <GlassInput
                      value={newTaskTitle}
                      onChangeText={setNewTaskTitle}
                      placeholder="Add a new task..."
                      onSubmitEditing={handleAddTask}
                    />
                  </View>
                  <Pressable
                    onPress={handleAddTask}
                    disabled={addingTask || !newTaskTitle.trim()}
                    style={({ pressed }) => [
                      styles.addTaskBtn,
                      (pressed || addingTask || !newTaskTitle.trim()) && { opacity: 0.6 },
                    ]}
                  >
                    {addingTask ? (
                      <ActivityIndicator size="small" color={GlassColors.accentDark} />
                    ) : (
                      <Plus size={18} color={GlassColors.accentDark} />
                    )}
                  </Pressable>
                </View>
                <GlassButton
                  variant="danger"
                  onPress={handleDeleteProject}
                  style={{ paddingVertical: 10 }}
                >
                  <Trash2 size={14} color={GlassColors.danger} />
                  <Text style={styles.deleteBtnText}>Delete Project</Text>
                </GlassButton>
              </View>
            ) : null}
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
  },
  title: { color: GlassColors.text, fontSize: 23, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 12, marginTop: 2 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  addPill: { paddingHorizontal: 12, paddingVertical: 8 },
  addText: { color: GlassColors.accent, fontSize: 12, fontWeight: "800" },
  closePill: { width: 36, height: 36, paddingHorizontal: 0, paddingVertical: 0 },
  list: { paddingHorizontal: 16, paddingBottom: 36 },
  offlineBox: { marginHorizontal: 16, padding: 22, alignItems: "center", gap: 8 },
  offlineTitle: { color: GlassColors.warning, fontSize: 15, fontWeight: "800" },
  offlineText: { color: GlassColors.textSecondary, fontSize: 12.5, textAlign: "center", lineHeight: 18 },
  emptyBox: { padding: 20 },
  emptyText: { color: GlassColors.textSecondary, fontSize: 13 },
  projCard: { padding: 15, marginBottom: 10, gap: 10 },
  projTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  projOrb: {
    width: 34,
    height: 34,
    borderRadius: 999,
    backgroundColor: "rgba(250, 204, 21, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.34)",
    alignItems: "center",
    justifyContent: "center",
  },
  projName: { color: GlassColors.text, fontSize: 15.5, fontWeight: "800" },
  projClient: { color: GlassColors.textSecondary, fontSize: 12, marginTop: 2 },
  pctText: { color: GlassColors.accent, fontSize: 14, fontWeight: "800" },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 999, backgroundColor: GlassColors.accent },
  projMetaRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  projMeta: { color: GlassColors.textMuted, fontSize: 11.5, fontWeight: "600" },
  tapHint: { color: GlassColors.accent, fontSize: 11.5, fontWeight: "700" },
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
  modalTitle: { color: GlassColors.text, fontSize: 17, fontWeight: "800" },
  modalSub: { color: GlassColors.textMuted, fontSize: 11, marginTop: 2 },
  primaryBtnText: { color: GlassColors.accentDark, fontSize: 14.5, fontWeight: "800" },
  taskCard: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12 },
  taskTitle: { color: GlassColors.text, fontSize: 13.5, fontWeight: "700" },
  taskSub: { color: GlassColors.textMuted, fontSize: 11, marginTop: 2 },
  priorityRow: { flexDirection: "row", gap: 6 },
  prioChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  prioChipActive: { backgroundColor: GlassColors.accent, borderColor: GlassColors.accent },
  prioText: { color: GlassColors.textSecondary, fontSize: 10.5, fontWeight: "700" },
  prioTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  addTaskRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  addTaskBtn: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: GlassColors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteBtnText: { color: GlassColors.danger, fontSize: 13.5, fontWeight: "700" },
});
