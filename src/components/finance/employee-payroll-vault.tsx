import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  History,
  Lock,
  Percent,
  Plus,
  Receipt,
  Settings2,
  ShieldCheck,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  WifiOff,
  X,
} from "lucide-react-native";
import { usePayroll } from "@/hooks/use-payroll";
import {
  COMMON_CURRENCIES,
  STARTER_PAYROLL_TAX_PRESETS,
  computeSalaryTaxesForAmount,
  convertCurrencyAmount,
  formatMoney,
  getFundingSourceLabel,
  normalizePayrollFundingSource,
  parseExpenseAmount,
  type CustomPayrollTaxRule,
  type OffAppPayrollEntry,
  type PayrollFundingSource,
  type PayrollTaxMode,
  type PayrollTeamMember,
} from "@/lib/finance-types";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  GlassPill,
  GlassSheet,
} from "@/components/liquid-glass";

interface EmployeePayrollVaultProps {
  baseCurrency: string;
  isOnline: boolean;
  userId?: string | null;
  onLogPayrollExpense?: (
    amount: number,
    employeeCount: number,
    currency: string,
    breakdownNote: string
  ) => Promise<void>;
}

export function EmployeePayrollVault({
  baseCurrency,
  isOnline,
  userId,
  onLogPayrollExpense,
}: EmployeePayrollVaultProps) {
  const {
    hasAccess,
    canManageSettings,
    settings,
    isUnlocked,
    unlockExpiresAt,
    summary,
    teamMembers,
    offAppEntries,
    auditLogs,
    isLoading,
    error,
    unlockVault,
    lockVault,
    updateSettings,
    saveTeamMemberSalary,
    saveOffAppEmployee,
    deletePayrollEntry,
  } = usePayroll(isOnline, userId);

  const displayCurrency = (baseCurrency || "USD").toUpperCase();
  const taxRules = settings.customPayrollTaxes || [];

  // Unlock state
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [enabling, setEnabling] = useState(false);
  const [loggingPayroll, setLoggingPayroll] = useState(false);

  // Team Member edit modal
  const [editingMember, setEditingMember] = useState<PayrollTeamMember | null>(null);
  const [memberSalary, setMemberSalary] = useState("");
  const [memberCurrency, setMemberCurrency] = useState(displayCurrency);
  const [memberActive, setMemberActive] = useState(true);
  const [memberFundingSource, setMemberFundingSource] =
    useState<PayrollFundingSource>("both");
  const [memberNotes, setMemberNotes] = useState("");
  const [savingMember, setSavingMember] = useState(false);

  // Off-app employee add/edit modal
  const [offAppModalOpen, setOffAppModalOpen] = useState(false);
  const [editingOffApp, setEditingOffApp] = useState<OffAppPayrollEntry | null>(null);
  const [offAppName, setOffAppName] = useState("");
  const [offAppRole, setOffAppRole] = useState("");
  const [offAppSalary, setOffAppSalary] = useState("");
  const [offAppCurrency, setOffAppCurrency] = useState(displayCurrency);
  const [offAppActive, setOffAppActive] = useState(true);
  const [offAppFundingSource, setOffAppFundingSource] =
    useState<PayrollFundingSource>("both");
  const [offAppNotes, setOffAppNotes] = useState("");
  const [savingOffApp, setSavingOffApp] = useState(false);

  // Custom Payroll Taxes modal
  const [taxModalOpen, setTaxModalOpen] = useState(false);
  const [newTaxName, setNewTaxName] = useState("");
  const [newTaxMode, setNewTaxMode] = useState<PayrollTaxMode>("percent");
  const [newTaxEmp, setNewTaxEmp] = useState("");
  const [newTaxEmpr, setNewTaxEmpr] = useState("");
  const [savingTaxes, setSavingTaxes] = useState(false);

  // Settings modal & Audit toggle
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [showAudit, setShowAudit] = useState(false);

  const totals = useMemo(() => {
    let gross = 0;
    let empTax = 0;
    let emprTax = 0;

    for (const [curr, amt] of Object.entries(summary.totalsByCurrency || {})) {
      gross += convertCurrencyAmount(Number(amt) || 0, curr, displayCurrency);
    }
    for (const [curr, amt] of Object.entries(summary.employeeTaxByCurrency || {})) {
      empTax += convertCurrencyAmount(Number(amt) || 0, curr, displayCurrency);
    }
    for (const [curr, amt] of Object.entries(summary.employerTaxByCurrency || {})) {
      emprTax += convertCurrencyAmount(Number(amt) || 0, curr, displayCurrency);
    }

    const sumBucket = (b?: {
      count: number;
      grossByCurrency: Record<string, number>;
      employerTaxByCurrency: Record<string, number>;
    }) => {
      let cost = 0;
      for (const [curr, amt] of Object.entries(b?.grossByCurrency || {})) {
        cost += convertCurrencyAmount(Number(amt) || 0, curr, displayCurrency);
      }
      for (const [curr, amt] of Object.entries(b?.employerTaxByCurrency || {})) {
        cost += convertCurrencyAmount(Number(amt) || 0, curr, displayCurrency);
      }
      return { count: b?.count || 0, cost };
    };

    const bySource = summary.byFundingSource;
    const crmChannel = sumBucket(bySource?.crm);
    const posChannel = sumBucket(bySource?.pos);
    const bothChannel = sumBucket(bySource?.both);

    return {
      gross,
      empTax,
      emprTax,
      netTakeHome: Math.max(0, gross - empTax),
      totalCompanyCost: gross + emprTax,
      crmChannel,
      posChannel,
      bothChannel,
    };
  }, [displayCurrency, summary]);

  const handleEnablePayroll = async () => {
    setEnabling(true);
    try {
      await updateSettings({ payrollEnabled: true });
    } catch (err) {
      Alert.alert(
        "Enable Failed",
        err instanceof Error ? err.message : "Could not enable payroll vault."
      );
    } finally {
      setEnabling(false);
    }
  };

  const handleUnlock = async () => {
    if (!password) {
      setUnlockError("Enter your DoneAsap account password to unlock.");
      return;
    }
    setUnlocking(true);
    setUnlockError(null);
    try {
      await unlockVault(password);
      setPassword("");
    } catch (err) {
      setUnlockError(
        err instanceof Error ? err.message : "Could not unlock payroll vault."
      );
    } finally {
      setUnlocking(false);
    }
  };

  const openMemberEditor = (member: PayrollTeamMember) => {
    setEditingMember(member);
    setMemberSalary(member.monthlySalary > 0 ? String(member.monthlySalary) : "");
    setMemberCurrency((member.currency || displayCurrency).toUpperCase());
    setMemberActive(member.isActive !== false);
    setMemberFundingSource(normalizePayrollFundingSource(member.fundingSource));
    setMemberNotes(member.notes || "");
  };

  const handleSaveMember = async () => {
    if (!editingMember) return;
    const salary = parseExpenseAmount(memberSalary);
    if (salary < 0) {
      Alert.alert("Invalid Salary", "Enter a valid monthly salary amount.");
      return;
    }
    setSavingMember(true);
    try {
      await saveTeamMemberSalary({
        memberUserId: editingMember.userId,
        monthlySalary: salary,
        currency: memberCurrency,
        isActive: memberActive,
        fundingSource: memberFundingSource,
        notes: memberNotes.trim() || null,
      });
      setEditingMember(null);
    } catch (err) {
      Alert.alert(
        "Save Failed",
        err instanceof Error ? err.message : "Could not save member salary."
      );
    } finally {
      setSavingMember(false);
    }
  };

  const openOffAppEditor = (entry?: OffAppPayrollEntry) => {
    setEditingOffApp(entry || null);
    setOffAppName(entry?.name || "");
    setOffAppRole(entry?.role || "");
    setOffAppSalary(entry && entry.monthlySalary > 0 ? String(entry.monthlySalary) : "");
    setOffAppCurrency((entry?.currency || displayCurrency).toUpperCase());
    setOffAppActive(entry ? entry.isActive !== false : true);
    setOffAppFundingSource(normalizePayrollFundingSource(entry?.fundingSource));
    setOffAppNotes(entry?.notes || "");
    setOffAppModalOpen(true);
  };

  const handleSaveOffApp = async () => {
    if (!offAppName.trim()) {
      Alert.alert("Name Required", "Enter the employee or contractor name.");
      return;
    }
    const salary = parseExpenseAmount(offAppSalary);
    if (salary <= 0) {
      Alert.alert("Salary Required", "Enter a monthly salary greater than 0.");
      return;
    }
    setSavingOffApp(true);
    try {
      await saveOffAppEmployee({
        id: editingOffApp?.id,
        name: offAppName.trim(),
        role: offAppRole.trim() || "Staff",
        monthlySalary: salary,
        currency: offAppCurrency,
        isActive: offAppActive,
        fundingSource: offAppFundingSource,
        notes: offAppNotes.trim() || null,
      });
      setOffAppModalOpen(false);
    } catch (err) {
      Alert.alert(
        "Save Failed",
        err instanceof Error ? err.message : "Could not save employee."
      );
    } finally {
      setSavingOffApp(false);
    }
  };

  const handleDeleteEntry = (id: string, label: string, onDone?: () => void) => {
    Alert.alert(
      `Remove "${label}" from payroll?`,
      "This deletes the encrypted salary entry.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            try {
              await deletePayrollEntry(id);
              onDone?.();
            } catch (err) {
              Alert.alert(
                "Delete Failed",
                err instanceof Error ? err.message : "Could not delete entry."
              );
            }
          },
        },
      ]
    );
  };

  const persistTaxRules = async (nextRules: CustomPayrollTaxRule[]) => {
    setSavingTaxes(true);
    try {
      await updateSettings({ customPayrollTaxes: nextRules });
    } catch (err) {
      Alert.alert(
        "Tax Update Failed",
        err instanceof Error ? err.message : "Could not update payroll tax rules."
      );
    } finally {
      setSavingTaxes(false);
    }
  };

  const handleApplyPreset = async (presetIndex: number) => {
    const preset = STARTER_PAYROLL_TAX_PRESETS[presetIndex];
    if (!preset) return;
    const nextRules: CustomPayrollTaxRule[] = preset.rules.map((r, idx) => ({
      ...r,
      id: `ptax-${Date.now()}-${idx}`,
    }));
    await persistTaxRules(nextRules);
  };

  const handleAddTaxRule = async () => {
    const name = newTaxName.trim();
    if (!name) {
      Alert.alert("Name Required", "Enter a payroll tax or contribution name (e.g., PAYE, NAPSA).");
      return;
    }
    const empRate = parseExpenseAmount(newTaxEmp);
    const emprRate = parseExpenseAmount(newTaxEmpr);
    if (empRate === 0 && emprRate === 0) {
      Alert.alert("Rate Required", "Enter an employee deduction or employer contribution.");
      return;
    }
    const next: CustomPayrollTaxRule = {
      id: `ptax-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      mode: newTaxMode,
      employeeRate: empRate,
      employerRate: emprRate,
      enabled: true,
    };
    await persistTaxRules([...taxRules, next]);
    setNewTaxName("");
    setNewTaxEmp("");
    setNewTaxEmpr("");
  };

  const handleToggleSetting = async (patch: {
    payrollEnabled?: boolean;
    allowAccountantAccess?: boolean;
    requirePasswordUnlock?: boolean;
  }) => {
    setSavingSettings(true);
    try {
      await updateSettings(patch);
    } catch (err) {
      Alert.alert(
        "Settings Error",
        err instanceof Error ? err.message : "Could not update security settings."
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleLogPayroll = async () => {
    if (!onLogPayrollExpense || totals.totalCompanyCost <= 0) return;
    Alert.alert(
      "Log Monthly Payroll Expense?",
      `Record ${formatMoney(totals.totalCompanyCost, displayCurrency)} (${summary.activeEmployeeCount} active staff, including employer taxes) under Payroll & Salaries?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Log Expense",
          onPress: async () => {
            setLoggingPayroll(true);
            try {
              const note = `Monthly payroll for ${summary.activeEmployeeCount} staff · Gross ${formatMoney(
                totals.gross,
                displayCurrency
              )}, Employer tax ${formatMoney(totals.emprTax, displayCurrency)}, Employee tax ${formatMoney(
                totals.empTax,
                displayCurrency
              )}`;
              await onLogPayrollExpense(
                Math.round(totals.totalCompanyCost * 100) / 100,
                summary.activeEmployeeCount,
                displayCurrency,
                note
              );
              Alert.alert("Payroll Logged", "Added to Expenses under Payroll & Salaries.");
            } finally {
              setLoggingPayroll(false);
            }
          },
        },
      ]
    );
  };

  if (!isOnline) {
    return (
      <GlassCard variant="warning" radius={22} style={styles.stateCard}>
        <WifiOff size={24} color={GlassColors.warning} />
        <Text style={styles.stateTitle}>Online Connection Required</Text>
        <Text style={styles.stateSub}>
          Encrypted employee salaries are decrypted live on the server and never cached locally on device storage.
        </Text>
      </GlassCard>
    );
  }

  if (isLoading && !hasAccess && !settings.payrollEnabled) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator color={GlassColors.accent} />
        <Text style={styles.loadingText}>Checking encrypted payroll vault...</Text>
      </View>
    );
  }

  if (!hasAccess) {
    return (
      <GlassCard variant="warning" radius={22} style={styles.stateCard}>
        <Lock size={24} color={GlassColors.warning} />
        <Text style={styles.stateTitle}>Payroll Vault Restricted</Text>
        <Text style={styles.stateSub}>
          Employee payroll is restricted to the workspace Owner (and Accountants when granted access by the Owner).
        </Text>
      </GlassCard>
    );
  }

  if (!settings.payrollEnabled) {
    return (
      <GlassCard variant="accent" radius={22} style={styles.stateCard}>
        <ShieldCheck size={28} color={GlassColors.accent} />
        <Text style={styles.stateTitle}>Encrypted Employee Payroll</Text>
        <Text style={styles.stateSub}>
          Track team &amp; off-app salaries with AES-256-GCM encryption, password-protected unlock, custom employee/employer payroll taxes (PAYE, NAPSA, UIF, FICA), and audit logging.
        </Text>
        {canManageSettings ? (
          <GlassButton
            onPress={() => {
              void handleEnablePayroll();
            }}
            disabled={enabling}
            style={{ marginTop: 6, width: "100%" }}
          >
            {enabling ? (
              <ActivityIndicator color={GlassColors.accentDark} />
            ) : (
              <>
                <ShieldCheck size={16} color={GlassColors.accentDark} />
                <Text style={styles.primaryBtnText}>Enable Payroll Vault</Text>
              </>
            )}
          </GlassButton>
        ) : (
          <Text style={styles.mutedNote}>
            Ask your workspace Owner to enable Payroll tracking.
          </Text>
        )}
      </GlassCard>
    );
  }

  // Locked Gate
  if (settings.requirePasswordUnlock && !isUnlocked) {
    return (
      <GlassCard radius={22} style={styles.lockCard}>
        <View style={styles.lockIconOrb}>
          <Lock size={24} color={GlassColors.accent} />
        </View>
        <Text style={styles.stateTitle}>Payroll Vault Locked</Text>
        <Text style={styles.stateSub}>
          Re-enter your DoneAsap account password to decrypt individual salaries for 15 minutes.
        </Text>

        {summary.activeEmployeeCount > 0 ? (
          <GlassCard variant="clear" radius={14} style={styles.lockedSummaryBar}>
            <Text style={styles.lockedSummaryText}>
              {summary.activeEmployeeCount} active staff · Monthly Cost{" "}
              <Text style={{ color: GlassColors.text, fontWeight: "800" }}>
                {formatMoney(totals.totalCompanyCost, displayCurrency)}
              </Text>
            </Text>
          </GlassCard>
        ) : null}

        {unlockError ? (
          <GlassCard variant="danger" radius={12} style={styles.errorBox}>
            <Text style={styles.errorText}>{unlockError}</Text>
          </GlassCard>
        ) : null}

        <View style={styles.passwordWrap}>
          <GlassInput
            value={password}
            onChangeText={setPassword}
            placeholder="DoneAsap account password"
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            style={{ paddingRight: 44 }}
            onSubmitEditing={() => {
              void handleUnlock();
            }}
          />
          <Pressable
            onPress={() => setShowPassword((v) => !v)}
            hitSlop={10}
            style={styles.eyeBtn}
          >
            {showPassword ? (
              <EyeOff size={17} color={GlassColors.textSecondary} />
            ) : (
              <Eye size={17} color={GlassColors.textSecondary} />
            )}
          </Pressable>
        </View>

        <GlassButton
          onPress={() => {
            void handleUnlock();
          }}
          disabled={unlocking}
        >
          {unlocking ? (
            <ActivityIndicator color={GlassColors.accentDark} />
          ) : (
            <>
              <Unlock size={15} color={GlassColors.accentDark} />
              <Text style={styles.primaryBtnText}>Unlock Encrypted Vault</Text>
            </>
          )}
        </GlassButton>
      </GlassCard>
    );
  }

  // Unlocked Vault View
  return (
    <View style={styles.wrap}>
      {/* Vault Control Bar */}
      <GlassCard variant="success" radius={18} style={styles.statusBar}>
        <View style={styles.statusLeft}>
          <Unlock size={15} color={GlassColors.success} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.unlockedTitle} numberOfLines={1}>
              AES-256 Vault Unlocked
            </Text>
            <Text style={styles.unlockedMeta} numberOfLines={1}>
              {unlockExpiresAt
                ? `Auto-locks ${new Date(unlockExpiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                : "Password lock disabled"}
            </Text>
          </View>
        </View>

        <View style={styles.statusActions}>
          <GlassPill
            onPress={() => setTaxModalOpen(true)}
            style={styles.smallPill}
          >
            <Percent size={12} color={GlassColors.violet} />
            <Text style={styles.smallPillText}>Taxes ({taxRules.filter((r) => r.enabled).length})</Text>
          </GlassPill>
          {canManageSettings ? (
            <GlassPill
              onPress={() => setSettingsModalOpen(true)}
              style={styles.iconPill}
            >
              <Settings2 size={13} color={GlassColors.text} />
            </GlassPill>
          ) : null}
          {settings.requirePasswordUnlock ? (
            <GlassPill
              variant="danger"
              onPress={() => {
                void lockVault();
              }}
              style={styles.iconPill}
            >
              <Lock size={13} color={GlassColors.danger} />
            </GlassPill>
          ) : null}
        </View>
      </GlassCard>

      {error ? (
        <GlassCard variant="danger" radius={14} style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
        </GlassCard>
      ) : null}

      {/* Summary KPI Grid */}
      <View style={styles.kpiRow}>
        <GlassCard radius={18} style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>MONTHLY GROSS</Text>
          <Text style={styles.kpiVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            {formatMoney(totals.gross, displayCurrency, { compact: true })}
          </Text>
          <Text style={styles.kpiMeta}>
            {summary.activeEmployeeCount} active staff
          </Text>
        </GlassCard>

        <GlassCard radius={18} style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>COMPANY COST</Text>
          <Text
            style={[styles.kpiVal, { color: GlassColors.accent }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {formatMoney(totals.totalCompanyCost, displayCurrency, { compact: true })}
          </Text>
          <Text style={styles.kpiMeta}>
            +{formatMoney(totals.emprTax, displayCurrency, { compact: true })} employer tax
          </Text>
        </GlassCard>
      </View>

      {/* Per-Channel Payroll Funding Split (CRM vs POS Walk-in vs Both) */}
      {(totals.crmChannel.cost > 0 ||
        totals.posChannel.cost > 0 ||
        totals.bothChannel.cost > 0) ? (
        <View style={styles.kpiRow}>
          <GlassCard radius={16} style={[styles.kpiCard, { padding: 11 }]}>
            <Text style={[styles.kpiLabel, { color: GlassColors.sky }]}>
              CRM ({totals.crmChannel.count})
            </Text>
            <Text style={styles.kpiMeta} numberOfLines={1}>
              {formatMoney(totals.crmChannel.cost, displayCurrency, { compact: true })}/mo
            </Text>
          </GlassCard>
          <GlassCard radius={16} style={[styles.kpiCard, { padding: 11 }]}>
            <Text style={[styles.kpiLabel, { color: GlassColors.accent }]}>
              POS ({totals.posChannel.count})
            </Text>
            <Text style={styles.kpiMeta} numberOfLines={1}>
              {formatMoney(totals.posChannel.cost, displayCurrency, { compact: true })}/mo
            </Text>
          </GlassCard>
          <GlassCard radius={16} style={[styles.kpiCard, { padding: 11 }]}>
            <Text style={[styles.kpiLabel, { color: GlassColors.violet }]}>
              BOTH ({totals.bothChannel.count})
            </Text>
            <Text style={styles.kpiMeta} numberOfLines={1}>
              {formatMoney(totals.bothChannel.cost, displayCurrency, { compact: true })}/mo
            </Text>
          </GlassCard>
        </View>
      ) : null}

      <View style={styles.kpiRow}>
        <GlassCard radius={18} style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>NET TAKE-HOME</Text>
          <Text
            style={[styles.kpiVal, { color: GlassColors.success }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {formatMoney(totals.netTakeHome, displayCurrency, { compact: true })}
          </Text>
          <Text style={styles.kpiMeta}>After employee tax</Text>
        </GlassCard>

        <GlassCard radius={18} style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>TAX REMITTANCE</Text>
          <Text
            style={[styles.kpiVal, { color: GlassColors.warning }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {formatMoney(totals.empTax + totals.emprTax, displayCurrency, { compact: true })}
          </Text>
          <Text style={styles.kpiMeta}>Emp + Employer</Text>
        </GlassCard>
      </View>

      {onLogPayrollExpense && totals.totalCompanyCost > 0 ? (
        <GlassButton
          variant="secondary"
          onPress={() => {
            void handleLogPayroll();
          }}
          disabled={loggingPayroll}
          style={{ paddingVertical: 11 }}
        >
          {loggingPayroll ? (
            <ActivityIndicator size="small" color={GlassColors.accent} />
          ) : (
            <>
              <Receipt size={14} color={GlassColors.accent} />
              <Text style={styles.logPayrollText}>
                Log Monthly Payroll as Expense ({formatMoney(totals.totalCompanyCost, displayCurrency)})
              </Text>
            </>
          )}
        </GlassButton>
      ) : null}

      {/* Team Members Section */}
      <GlassCard radius={22} style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleWrap}>
            <Users size={14} color={GlassColors.sky} />
            <Text style={styles.sectionTitle}>
              Team Members ({teamMembers.length})
            </Text>
          </View>
        </View>

        {teamMembers.length === 0 ? (
          <Text style={styles.emptyText}>No workspace team members found.</Text>
        ) : (
          <View style={{ gap: 8 }}>
            {teamMembers.map((member) => {
              const calc = computeSalaryTaxesForAmount(member.monthlySalary, taxRules);
              return (
                <Pressable
                  key={member.userId}
                  onPress={() => openMemberEditor(member)}
                  style={({ pressed }) => [
                    styles.personRow,
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{member.initials || "TM"}</Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.personName} numberOfLines={1}>
                      {member.name}
                    </Text>
                    <Text style={styles.personSub} numberOfLines={1}>
                      {member.jobTitle || member.roleLabel} ·{" "}
                      {getFundingSourceLabel(
                        normalizePayrollFundingSource(member.fundingSource)
                      )}
                      {!member.isActive ? " · Paused" : ""}
                    </Text>
                    {member.monthlySalary > 0 && taxRules.some((r) => r.enabled) ? (
                      <Text style={styles.personTaxMeta} numberOfLines={1}>
                        Net {formatMoney(calc.netTakeHome, member.currency)} · Cost{" "}
                        {formatMoney(calc.totalCompanyCost, member.currency)}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.personSalary}>
                    {member.monthlySalary > 0
                      ? formatMoney(member.monthlySalary, member.currency)
                      : "Set"}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </GlassCard>

      {/* Off-App Employees / Contractors */}
      <GlassCard radius={22} style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleWrap}>
            <UserPlus size={14} color={GlassColors.accent} />
            <Text style={styles.sectionTitle}>
              Off-App Staff ({offAppEntries.length})
            </Text>
          </View>
          <GlassPill
            variant="accent"
            onPress={() => openOffAppEditor()}
            style={styles.smallPill}
          >
            <Plus size={12} color={GlassColors.accent} />
            <Text style={[styles.smallPillText, { color: GlassColors.accent }]}>
              Add Staff
            </Text>
          </GlassPill>
        </View>

        {offAppEntries.length === 0 ? (
          <Text style={styles.emptyText}>
            Add employees or contractors who don&apos;t have a DoneAsap login yet.
          </Text>
        ) : (
          <View style={{ gap: 8 }}>
            {offAppEntries.map((entry) => {
              const calc = computeSalaryTaxesForAmount(entry.monthlySalary, taxRules);
              return (
                <Pressable
                  key={entry.id}
                  onPress={() => openOffAppEditor(entry)}
                  style={({ pressed }) => [
                    styles.personRow,
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <View style={[styles.avatar, { backgroundColor: "rgba(250, 204, 21, 0.16)" }]}>
                    <Text style={[styles.avatarText, { color: GlassColors.accent }]}>
                      {entry.name.slice(0, 2).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.personName} numberOfLines={1}>
                      {entry.name}
                    </Text>
                    <Text style={styles.personSub} numberOfLines={1}>
                      {entry.role} ·{" "}
                      {getFundingSourceLabel(
                        normalizePayrollFundingSource(entry.fundingSource)
                      )}
                      {!entry.isActive ? " · Paused" : ""}
                    </Text>
                    {taxRules.some((r) => r.enabled) ? (
                      <Text style={styles.personTaxMeta} numberOfLines={1}>
                        Net {formatMoney(calc.netTakeHome, entry.currency)} · Cost{" "}
                        {formatMoney(calc.totalCompanyCost, entry.currency)}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.personSalary}>
                    {formatMoney(entry.monthlySalary, entry.currency)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </GlassCard>

      {/* Audit Log */}
      <GlassCard radius={22} style={styles.sectionCard}>
        <Pressable
          onPress={() => setShowAudit((v) => !v)}
          style={styles.sectionHeader}
        >
          <View style={styles.sectionTitleWrap}>
            <History size={14} color={GlassColors.textSecondary} />
            <Text style={styles.sectionTitle}>
              Security Audit Trail ({auditLogs.length})
            </Text>
          </View>
          {showAudit ? (
            <ChevronUp size={16} color={GlassColors.textSecondary} />
          ) : (
            <ChevronDown size={16} color={GlassColors.textSecondary} />
          )}
        </Pressable>

        {showAudit ? (
          auditLogs.length === 0 ? (
            <Text style={styles.emptyText}>No audit events recorded yet.</Text>
          ) : (
            <View style={{ gap: 8 }}>
              {auditLogs.slice(0, 15).map((log) => (
                <View key={log.id} style={styles.auditRow}>
                  <Text style={styles.auditSummary}>{log.summary}</Text>
                  <Text style={styles.auditMeta}>
                    {log.actorName} · {new Date(log.createdAt).toLocaleString()}
                  </Text>
                </View>
              ))}
            </View>
          )
        ) : null}
      </GlassCard>

      {/* Edit Team Member Salary Modal */}
      <Modal
        visible={Boolean(editingMember)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!savingMember) setEditingMember(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {editingMember?.name || "Team Member Salary"}
              </Text>
              <GlassPill
                onPress={() => !savingMember && setEditingMember(null)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 11, paddingBottom: 10 }}
            >
              <Text style={styles.fieldLabel}>GROSS MONTHLY SALARY ({memberCurrency})</Text>
              <GlassInput
                value={memberSalary}
                onChangeText={setMemberSalary}
                placeholder="e.g. 15000"
                keyboardType="decimal-pad"
              />

              <Text style={styles.fieldLabel}>CURRENCY</Text>
              <View style={styles.chipsWrap}>
                {COMMON_CURRENCIES.map((cur) => (
                  <Pressable
                    key={cur}
                    onPress={() => setMemberCurrency(cur)}
                    style={[styles.chip, memberCurrency === cur && styles.chipActive]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        memberCurrency === cur && styles.chipTextActive,
                      ]}
                    >
                      {cur}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.fieldLabel}>PAID FROM (REVENUE SOURCE)</Text>
              <View style={styles.chipsWrap}>
                {(
                  [
                    { id: "both", label: "Both (Shared)" },
                    { id: "crm", label: "CRM Revenue" },
                    { id: "pos", label: "POS Walk-in" },
                  ] as const
                ).map((opt) => (
                  <Pressable
                    key={opt.id}
                    onPress={() => setMemberFundingSource(opt.id)}
                    style={[
                      styles.chip,
                      memberFundingSource === opt.id && styles.chipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        memberFundingSource === opt.id && styles.chipTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Include in Active Monthly Payroll</Text>
                <Switch
                  value={memberActive}
                  onValueChange={setMemberActive}
                  trackColor={{ false: "rgba(255,255,255,0.15)", true: GlassColors.accent }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <GlassInput
                value={memberNotes}
                onChangeText={setMemberNotes}
                placeholder="Optional encrypted notes (bank ref, pay date)"
              />

              <GlassButton
                onPress={() => {
                  void handleSaveMember();
                }}
                disabled={savingMember}
              >
                {savingMember ? (
                  <ActivityIndicator color={GlassColors.accentDark} />
                ) : (
                  <Text style={styles.primaryBtnText}>Save Encrypted Salary</Text>
                )}
              </GlassButton>

              {editingMember?.payrollEntryId ? (
                <GlassButton
                  variant="danger"
                  onPress={() =>
                    handleDeleteEntry(
                      editingMember.payrollEntryId!,
                      editingMember.name,
                      () => setEditingMember(null)
                    )
                  }
                  disabled={savingMember}
                >
                  <Trash2 size={14} color={GlassColors.danger} />
                  <Text style={styles.dangerBtnText}>Clear Salary Entry</Text>
                </GlassButton>
              ) : null}
            </ScrollView>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>

      {/* Add / Edit Off-App Staff Modal */}
      <Modal
        visible={offAppModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!savingOffApp) setOffAppModalOpen(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingOffApp ? "Edit Staff Salary" : "Add Off-App Staff"}
              </Text>
              <GlassPill
                onPress={() => !savingOffApp && setOffAppModalOpen(false)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 11, paddingBottom: 10 }}
            >
              <GlassInput
                value={offAppName}
                onChangeText={setOffAppName}
                placeholder="Full Name *"
              />
              <GlassInput
                value={offAppRole}
                onChangeText={setOffAppRole}
                placeholder="Role / Title (e.g. Store Cashier, Driver)"
              />
              <GlassInput
                value={offAppSalary}
                onChangeText={setOffAppSalary}
                placeholder={`Gross Monthly Salary (${offAppCurrency}) *`}
                keyboardType="decimal-pad"
              />

              <View style={styles.chipsWrap}>
                {COMMON_CURRENCIES.map((cur) => (
                  <Pressable
                    key={cur}
                    onPress={() => setOffAppCurrency(cur)}
                    style={[styles.chip, offAppCurrency === cur && styles.chipActive]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        offAppCurrency === cur && styles.chipTextActive,
                      ]}
                    >
                      {cur}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.fieldLabel}>PAID FROM (REVENUE SOURCE)</Text>
              <View style={styles.chipsWrap}>
                {(
                  [
                    { id: "both", label: "Both (Shared)" },
                    { id: "crm", label: "CRM Revenue" },
                    { id: "pos", label: "POS Walk-in" },
                  ] as const
                ).map((opt) => (
                  <Pressable
                    key={opt.id}
                    onPress={() => setOffAppFundingSource(opt.id)}
                    style={[
                      styles.chip,
                      offAppFundingSource === opt.id && styles.chipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        offAppFundingSource === opt.id && styles.chipTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Active on Payroll</Text>
                <Switch
                  value={offAppActive}
                  onValueChange={setOffAppActive}
                  trackColor={{ false: "rgba(255,255,255,0.15)", true: GlassColors.accent }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <GlassInput
                value={offAppNotes}
                onChangeText={setOffAppNotes}
                placeholder="Optional encrypted notes"
              />

              <GlassButton
                onPress={() => {
                  void handleSaveOffApp();
                }}
                disabled={savingOffApp}
              >
                {savingOffApp ? (
                  <ActivityIndicator color={GlassColors.accentDark} />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {editingOffApp ? "Save Changes" : "Add to Encrypted Payroll"}
                  </Text>
                )}
              </GlassButton>

              {editingOffApp ? (
                <GlassButton
                  variant="danger"
                  onPress={() =>
                    handleDeleteEntry(editingOffApp.id, editingOffApp.name, () =>
                      setOffAppModalOpen(false)
                    )
                  }
                  disabled={savingOffApp}
                >
                  <Trash2 size={14} color={GlassColors.danger} />
                  <Text style={styles.dangerBtnText}>Remove Employee</Text>
                </GlassButton>
              ) : null}
            </ScrollView>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>

      {/* Custom Payroll Tax Rules Modal */}
      <Modal
        visible={taxModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!savingTaxes) setTaxModalOpen(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Custom Payroll Tax Rules</Text>
              <GlassPill
                onPress={() => !savingTaxes && setTaxModalOpen(false)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 11, paddingBottom: 12 }}
            >
              <Text style={styles.fieldLabel}>QUICK COUNTRY PRESETS</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}
              >
                {STARTER_PAYROLL_TAX_PRESETS.map((preset, idx) => (
                  <Pressable
                    key={preset.shortLabel}
                    disabled={savingTaxes}
                    onPress={() => {
                      void handleApplyPreset(idx);
                    }}
                    style={styles.chip}
                  >
                    <Text style={styles.chipText}>{preset.shortLabel}</Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Text style={styles.fieldLabel}>ACTIVE RULES ({taxRules.length})</Text>
              {taxRules.length === 0 ? (
                <Text style={styles.emptyText}>
                  No payroll tax rules set. Pick a preset or add one below.
                </Text>
              ) : (
                taxRules.map((rule) => (
                  <View key={rule.id} style={styles.taxRuleRow}>
                    <Pressable
                      onPress={() => {
                        const next = taxRules.map((r) =>
                          r.id === rule.id ? { ...r, enabled: !r.enabled } : r
                        );
                        void persistTaxRules(next);
                      }}
                      style={{ flex: 1, minWidth: 0 }}
                    >
                      <Text
                        style={[
                          styles.personName,
                          !rule.enabled && {
                            color: GlassColors.textMuted,
                            textDecorationLine: "line-through",
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {rule.name}
                      </Text>
                      <Text style={styles.personSub}>
                        Emp: {rule.mode === "percent" ? `${rule.employeeRate}%` : formatMoney(rule.employeeRate, displayCurrency)} · Empr:{" "}
                        {rule.mode === "percent" ? `${rule.employerRate}%` : formatMoney(rule.employerRate, displayCurrency)}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        void persistTaxRules(
                          taxRules.filter((r) => r.id !== rule.id)
                        );
                      }}
                      hitSlop={10}
                      style={styles.trashBtn}
                    >
                      <Trash2 size={14} color={GlassColors.danger} />
                    </Pressable>
                  </View>
                ))
              )}

              <Text style={styles.fieldLabel}>ADD CUSTOM TAX / CONTRIBUTION</Text>
              <GlassCard variant="clear" radius={16} style={styles.addTaxBox}>
                <GlassInput
                  value={newTaxName}
                  onChangeText={setNewTaxName}
                  placeholder="Name (e.g. PAYE, NAPSA, NHIMA, FICA)"
                />
                <View style={styles.chipsWrap}>
                  {(
                    [
                      { id: "percent", label: "% of Gross" },
                      { id: "fixed", label: "Fixed / Month" },
                    ] as const
                  ).map((m) => (
                    <Pressable
                      key={m.id}
                      onPress={() => setNewTaxMode(m.id)}
                      style={[styles.chip, newTaxMode === m.id && styles.chipActive]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          newTaxMode === m.id && styles.chipTextActive,
                        ]}
                      >
                        {m.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.kpiRow}>
                  <GlassInput
                    value={newTaxEmp}
                    onChangeText={setNewTaxEmp}
                    placeholder={newTaxMode === "percent" ? "Employee %" : "Employee amt"}
                    keyboardType="decimal-pad"
                    style={{ flex: 1 }}
                  />
                  <GlassInput
                    value={newTaxEmpr}
                    onChangeText={setNewTaxEmpr}
                    placeholder={newTaxMode === "percent" ? "Employer %" : "Employer amt"}
                    keyboardType="decimal-pad"
                    style={{ flex: 1 }}
                  />
                </View>
                <GlassButton
                  onPress={() => {
                    void handleAddTaxRule();
                  }}
                  disabled={savingTaxes}
                  style={{ paddingVertical: 11 }}
                >
                  {savingTaxes ? (
                    <ActivityIndicator color={GlassColors.accentDark} />
                  ) : (
                    <>
                      <Plus size={14} color={GlassColors.accentDark} />
                      <Text style={styles.primaryBtnText}>Add Payroll Tax Rule</Text>
                    </>
                  )}
                </GlassButton>
              </GlassCard>
            </ScrollView>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>

      {/* Security Settings Modal (Owner Only) */}
      <Modal
        visible={settingsModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!savingSettings) setSettingsModalOpen(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Payroll Security Settings</Text>
              <GlassPill
                onPress={() => !savingSettings && setSettingsModalOpen(false)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            <View style={{ gap: 14, paddingBottom: 10 }}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.switchLabel}>Require Password Unlock</Text>
                  <Text style={styles.personSub}>
                    Prompt for account password every 15 minutes before decrypting salaries.
                  </Text>
                </View>
                <Switch
                  disabled={savingSettings}
                  value={settings.requirePasswordUnlock}
                  onValueChange={(val) => {
                    void handleToggleSetting({ requirePasswordUnlock: val });
                  }}
                  trackColor={{ false: "rgba(255,255,255,0.15)", true: GlassColors.accent }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View style={styles.switchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.switchLabel}>Allow Accountant Access</Text>
                  <Text style={styles.personSub}>
                    Let workspace Accountants view and manage payroll entries &amp; taxes.
                  </Text>
                </View>
                <Switch
                  disabled={savingSettings}
                  value={settings.allowAccountantAccess}
                  onValueChange={(val) => {
                    void handleToggleSetting({ allowAccountantAccess: val });
                  }}
                  trackColor={{ false: "rgba(255,255,255,0.15)", true: GlassColors.accent }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View style={styles.switchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.switchLabel}>Enable Payroll Tracking</Text>
                  <Text style={styles.personSub}>
                    Turn off to hide payroll from Finance without deleting encrypted data.
                  </Text>
                </View>
                <Switch
                  disabled={savingSettings}
                  value={settings.payrollEnabled}
                  onValueChange={(val) => {
                    void handleToggleSetting({ payrollEnabled: val });
                    if (!val) setSettingsModalOpen(false);
                  }}
                  trackColor={{ false: "rgba(255,255,255,0.15)", true: GlassColors.accent }}
                  thumbColor="#FFFFFF"
                />
              </View>
            </View>
          </GlassSheet>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 12,
  },
  centerBox: {
    paddingVertical: 40,
    alignItems: "center",
    gap: 10,
  },
  loadingText: {
    color: GlassColors.textSecondary,
    fontSize: 13,
  },
  stateCard: {
    padding: 22,
    alignItems: "center",
    gap: 10,
  },
  stateTitle: {
    color: GlassColors.text,
    fontSize: 17,
    fontWeight: "800",
    textAlign: "center",
  },
  stateSub: {
    color: GlassColors.textSecondary,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
  mutedNote: {
    color: GlassColors.textMuted,
    fontSize: 12,
    marginTop: 4,
  },
  lockCard: {
    padding: 20,
    gap: 12,
  },
  lockIconOrb: {
    width: 50,
    height: 50,
    borderRadius: 999,
    alignSelf: "center",
    backgroundColor: "rgba(250, 204, 21, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.36)",
    alignItems: "center",
    justifyContent: "center",
  },
  lockedSummaryBar: {
    padding: 11,
    alignItems: "center",
  },
  lockedSummaryText: {
    color: GlassColors.textSecondary,
    fontSize: 12.5,
  },
  passwordWrap: {
    position: "relative",
    justifyContent: "center",
  },
  eyeBtn: {
    position: "absolute",
    right: 14,
    height: "100%",
    justifyContent: "center",
  },
  errorBox: {
    padding: 11,
  },
  errorText: {
    color: GlassColors.danger,
    fontSize: 12.5,
  },
  statusBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    gap: 8,
  },
  statusLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
  },
  unlockedTitle: {
    color: GlassColors.success,
    fontSize: 12.5,
    fontWeight: "800",
  },
  unlockedMeta: {
    color: GlassColors.textSecondary,
    fontSize: 11,
  },
  statusActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  smallPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  iconPill: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  smallPillText: {
    color: GlassColors.text,
    fontSize: 11.5,
    fontWeight: "700",
  },
  kpiRow: {
    flexDirection: "row",
    gap: 10,
  },
  kpiCard: {
    flex: 1,
    padding: 14,
    gap: 3,
  },
  kpiLabel: {
    color: GlassColors.textMuted,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  kpiVal: {
    color: GlassColors.text,
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.3,
    marginTop: 2,
  },
  kpiMeta: {
    color: GlassColors.textSecondary,
    fontSize: 11,
  },
  logPayrollText: {
    color: GlassColors.accent,
    fontSize: 12.5,
    fontWeight: "800",
  },
  sectionCard: {
    padding: 16,
    gap: 10,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  sectionTitleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  sectionTitle: {
    color: GlassColors.text,
    fontSize: 14,
    fontWeight: "800",
  },
  emptyText: {
    color: GlassColors.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
  },
  personRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 15,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: "rgba(56, 189, 248, 0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: GlassColors.sky,
    fontSize: 12,
    fontWeight: "800",
  },
  personName: {
    color: GlassColors.text,
    fontSize: 13.5,
    fontWeight: "700",
  },
  personSub: {
    color: GlassColors.textMuted,
    fontSize: 11.5,
    marginTop: 1,
  },
  personTaxMeta: {
    color: GlassColors.textSecondary,
    fontSize: 10.5,
    marginTop: 2,
  },
  personSalary: {
    color: GlassColors.accent,
    fontSize: 13.5,
    fontWeight: "800",
  },
  auditRow: {
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.06)",
    gap: 2,
  },
  auditSummary: {
    color: GlassColors.text,
    fontSize: 12.5,
    fontWeight: "600",
  },
  auditMeta: {
    color: GlassColors.textMuted,
    fontSize: 11,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(2, 6, 16, 0.66)",
    justifyContent: "flex-end",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  modalTitle: {
    color: GlassColors.text,
    fontSize: 17,
    fontWeight: "800",
    flex: 1,
  },
  closePill: {
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  fieldLabel: {
    color: GlassColors.textMuted,
    fontSize: 10.5,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  chipActive: {
    backgroundColor: GlassColors.accent,
    borderColor: GlassColors.accent,
  },
  chipText: {
    color: GlassColors.textSecondary,
    fontSize: 12,
    fontWeight: "700",
  },
  chipTextActive: {
    color: GlassColors.accentDark,
    fontWeight: "800",
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 4,
  },
  switchLabel: {
    color: GlassColors.text,
    fontSize: 13.5,
    fontWeight: "700",
  },
  taxRuleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    padding: 10,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  trashBtn: {
    width: 28,
    height: 28,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(239, 68, 68, 0.14)",
  },
  addTaxBox: {
    padding: 12,
    gap: 9,
  },
  primaryBtnText: {
    color: GlassColors.accentDark,
    fontSize: 14,
    fontWeight: "800",
  },
  dangerBtnText: {
    color: GlassColors.danger,
    fontSize: 13.5,
    fontWeight: "800",
  },
});
