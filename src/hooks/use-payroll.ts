import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type {
  OffAppPayrollEntry,
  PayrollAuditEntry,
  PayrollFundingSource,
  PayrollSettings,
  PayrollSummary,
  PayrollTeamMember,
} from "@/lib/finance-types";

// Keep short-lived payroll unlock token strictly in memory (never written to disk/SQLite).
let memoryPayrollUnlockToken: string | null = null;

export function clearMemoryPayrollUnlockToken(): void {
  memoryPayrollUnlockToken = null;
}

export interface PayrollState {
  hasAccess: boolean;
  canManageSettings: boolean;
  settings: PayrollSettings;
  isUnlocked: boolean;
  unlockExpiresAt: string | null;
  summary: PayrollSummary;
  teamMembers: PayrollTeamMember[];
  offAppEntries: OffAppPayrollEntry[];
  auditLogs: PayrollAuditEntry[];
}

const DEFAULT_PAYROLL_STATE: PayrollState = {
  hasAccess: false,
  canManageSettings: false,
  settings: {
    payrollEnabled: false,
    allowAccountantAccess: false,
    requirePasswordUnlock: true,
    customPayrollTaxes: [],
  },
  isUnlocked: false,
  unlockExpiresAt: null,
  summary: {
    activeEmployeeCount: 0,
    totalsByCurrency: {},
    employeeTaxByCurrency: {},
    employerTaxByCurrency: {},
    byFundingSource: {
      crm: { count: 0, grossByCurrency: {}, employerTaxByCurrency: {} },
      pos: { count: 0, grossByCurrency: {}, employerTaxByCurrency: {} },
      both: { count: 0, grossByCurrency: {}, employerTaxByCurrency: {} },
    },
  },
  teamMembers: [],
  offAppEntries: [],
  auditLogs: [],
};

function getUnlockHeaders(): Record<string, string> {
  return memoryPayrollUnlockToken
    ? { "x-payroll-unlock-token": memoryPayrollUnlockToken }
    : {};
}

export function usePayroll(isOnline = true, userId?: string | null) {
  const [state, setState] = useState<PayrollState>(DEFAULT_PAYROLL_STATE);
  const [isLoading, setIsLoading] = useState(Boolean(isOnline && userId));
  const [error, setError] = useState<string | null>(null);

  const applyPayload = useCallback((data: Record<string, any>) => {
    const unlocked = Boolean(data.isUnlocked);
    if (!unlocked) {
      memoryPayrollUnlockToken = null;
    }
    setState({
      hasAccess: Boolean(data.hasAccess),
      canManageSettings: Boolean(data.canManageSettings),
      settings: data.settings || DEFAULT_PAYROLL_STATE.settings,
      isUnlocked: unlocked,
      unlockExpiresAt: data.unlockExpiresAt || null,
      summary: data.summary || DEFAULT_PAYROLL_STATE.summary,
      teamMembers: Array.isArray(data.teamMembers)
        ? (data.teamMembers as PayrollTeamMember[])
        : [],
      offAppEntries: Array.isArray(data.offAppEntries)
        ? (data.offAppEntries as OffAppPayrollEntry[])
        : [],
      auditLogs: Array.isArray(data.auditLogs)
        ? (data.auditLogs as PayrollAuditEntry[])
        : [],
    });
  }, []);

  const refetch = useCallback(async () => {
    if (!isOnline || !userId) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const res = await apiFetch<Record<string, any>>("/api/expenses/payroll", {
        headers: getUnlockHeaders(),
      });
      if (res.status === 403) {
        setState(DEFAULT_PAYROLL_STATE);
        setError(null);
        return;
      }
      if (!res.ok) {
        setError(res.error || "Failed to load employee payroll");
        return;
      }
      applyPayload(res.data || {});
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading employee payroll");
    } finally {
      setIsLoading(false);
    }
  }, [applyPayload, isOnline, userId]);

  useEffect(() => {
    let active = true;
    if (!userId) {
      memoryPayrollUnlockToken = null;
      return () => {
        active = false;
      };
    }
    if (!isOnline) {
      return () => {
        active = false;
      };
    }

    apiFetch<Record<string, any>>("/api/expenses/payroll", {
      headers: getUnlockHeaders(),
    })
      .then((res) => {
        if (!active) return;
        if (res.status === 403) {
          setState(DEFAULT_PAYROLL_STATE);
          setError(null);
          return;
        }
        if (!res.ok) {
          setError(res.error || "Failed to load employee payroll");
          return;
        }
        applyPayload(res.data || {});
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Error loading employee payroll");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applyPayload, isOnline, userId]);

  const unlockVault = useCallback(
    async (password: string): Promise<boolean> => {
      const res = await apiFetch<{
        success?: boolean;
        isUnlocked?: boolean;
        unlockExpiresAt?: string;
        unlockToken?: string;
      }>("/api/expenses/payroll/unlock", {
        method: "POST",
        body: JSON.stringify({ password }),
      });

      if (!res.ok) {
        throw new Error(res.error || "Failed to unlock payroll vault");
      }

      if (res.data?.unlockToken) {
        memoryPayrollUnlockToken = res.data.unlockToken;
      }

      await refetch();
      return true;
    },
    [refetch]
  );

  const lockVault = useCallback(async () => {
    memoryPayrollUnlockToken = null;
    await apiFetch("/api/expenses/payroll/unlock", {
      method: "DELETE",
    }).catch(() => {});
    setState((prev) => ({
      ...prev,
      isUnlocked: false,
      unlockExpiresAt: null,
      teamMembers: [],
      offAppEntries: [],
      auditLogs: [],
    }));
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<PayrollSettings>): Promise<PayrollSettings> => {
      const res = await apiFetch<{ settings?: PayrollSettings }>(
        "/api/expenses/payroll/settings",
        {
          method: "PATCH",
          headers: getUnlockHeaders(),
          body: JSON.stringify(patch),
        }
      );
      if (!res.ok || !res.data?.settings) {
        throw new Error(res.error || "Failed to update payroll settings");
      }
      await refetch();
      return res.data.settings;
    },
    [refetch]
  );

  const saveTeamMemberSalary = useCallback(
    async (payload: {
      memberUserId: string;
      monthlySalary: number;
      currency: string;
      isActive?: boolean;
      fundingSource?: PayrollFundingSource;
      notes?: string | null;
    }): Promise<string> => {
      const res = await apiFetch<{ id?: string }>("/api/expenses/payroll", {
        method: "PUT",
        headers: getUnlockHeaders(),
        body: JSON.stringify({ ...payload, isOffApp: false }),
      });
      if (!res.ok) {
        if (res.status === 423) {
          memoryPayrollUnlockToken = null;
          await refetch();
        }
        throw new Error(res.error || "Failed to save salary");
      }
      await refetch();
      return String(res.data?.id || "");
    },
    [refetch]
  );

  const saveOffAppEmployee = useCallback(
    async (payload: {
      id?: string;
      name: string;
      role: string;
      monthlySalary: number;
      currency: string;
      isActive?: boolean;
      fundingSource?: PayrollFundingSource;
      notes?: string | null;
    }): Promise<string> => {
      const res = await apiFetch<{ id?: string }>("/api/expenses/payroll", {
        method: "PUT",
        headers: getUnlockHeaders(),
        body: JSON.stringify({ ...payload, isOffApp: true }),
      });
      if (!res.ok) {
        if (res.status === 423) {
          memoryPayrollUnlockToken = null;
          await refetch();
        }
        throw new Error(res.error || "Failed to save employee");
      }
      await refetch();
      return String(res.data?.id || "");
    },
    [refetch]
  );

  const deletePayrollEntry = useCallback(
    async (id: string): Promise<boolean> => {
      const res = await apiFetch(
        `/api/expenses/payroll?id=${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers: getUnlockHeaders(),
        }
      );
      if (!res.ok) {
        if (res.status === 423) {
          memoryPayrollUnlockToken = null;
          await refetch();
        }
        throw new Error(res.error || "Failed to delete payroll entry");
      }
      await refetch();
      return true;
    },
    [refetch]
  );

  return {
    ...state,
    isLoading,
    error,
    refetch,
    unlockVault,
    lockVault,
    updateSettings,
    saveTeamMemberSalary,
    saveOffAppEmployee,
    deletePayrollEntry,
  };
}
