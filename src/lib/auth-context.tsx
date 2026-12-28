import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import NetInfo from "@react-native-community/netinfo";
import { apiFetch, getStoredToken, saveStoredToken } from "./api";
import { clearLocalUserData, countPendingMutations, getSyncMeta, setSyncMeta } from "./db";
import { syncWithServer, type SyncRunSummary } from "./sync";
import { initRevenueCat, logoutRevenueCat } from "./revenuecat";
import {
  getPushPreferenceEnabled,
  registerForPushNotificationsAsync,
  unregisterPushTokenAsync,
} from "./notifications";
import { clearMemoryPayrollUnlockToken } from "@/hooks/use-payroll";

export interface MobileUser {
  id: string;
  email: string;
  name: string;
  role: string;
  emailVerified?: boolean;
  onboardingCompleted?: boolean;
  organizationName?: string | null;
  baseCurrency?: string;
}

export interface MobileEntitlement {
  accessMode: "active" | "read_only" | "activation_required";
  hasAccess: boolean;
  canManageBilling?: boolean;
  planName: string;
  planTier: string;
  billingCycle?: "monthly" | "annual" | null;
  billingProvider: "dodo" | "revenuecat" | "manual" | null;
  revenuecatStore: string | null;
  status: string | null;
  daysRemaining: number | null;
  hadPriorSubscription?: boolean;
}

interface AuthContextValue {
  user: MobileUser | null;
  entitlement: MobileEntitlement | null;
  isLoading: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  syncVersion: number;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signup: (params: {
    name: string;
    email: string;
    password: string;
    companyName?: string;
    currency?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  deleteAccount: (password: string) => Promise<{ ok: boolean; error?: string }>;
  triggerSync: () => Promise<SyncRunSummary | null>;
  refreshUser: () => Promise<MobileUser | null>;
  refreshBilling: () => Promise<MobileEntitlement | null>;
  syncBillingAfterPurchase: () => Promise<MobileEntitlement | null>;
  refreshLocalCounters: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MobileUser | null>(null);
  const [entitlement, setEntitlement] = useState<MobileEntitlement | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncVersion, setSyncVersion] = useState(0);

  const refreshLocalCounters = useCallback(async () => {
    const [cnt, last] = await Promise.all([
      countPendingMutations(),
      getSyncMeta("last_synced_at"),
    ]);
    setPendingCount(cnt);
    setLastSyncedAt(last);
    setSyncVersion((v) => v + 1);
  }, []);

  const refreshUser = useCallback(async (): Promise<MobileUser | null> => {
    try {
      const me = await apiFetch<{ user: MobileUser | null }>("/api/auth/me");
      if (me.ok && me.data?.user) {
        setUser(me.data.user);
        await setSyncMeta("cached_user_json", JSON.stringify(me.data.user)).catch(() => {});
        return me.data.user;
      }
    } catch {
      // Ignore offline error
    }
    return null;
  }, []);

  const refreshBilling = useCallback(async (): Promise<MobileEntitlement | null> => {
    try {
      const res = await apiFetch<any>("/api/billing/status");
      if (res.ok && res.data) {
        const sub = res.data.subscription;
        const subStatus = String(sub?.status || "").toLowerCase();
        const hadPriorSubscription = Boolean(
          sub?.trialEndsAt ||
            sub?.hasDodoSubscription ||
            sub?.billingProvider ||
            ["active", "trialing", "cancelled", "canceled", "expired", "past_due"].includes(
              subStatus
            )
        );
        const nextEnt: MobileEntitlement = {
          accessMode: res.data.accessMode || "activation_required",
          hasAccess: Boolean(res.data.hasAccess),
          canManageBilling: res.data.canManageBilling !== false,
          planName: res.data.plan?.name || "Starter",
          planTier: res.data.plan?.id || "starter",
          billingCycle:
            sub?.billingCycle === "annual" || sub?.billingCycle === "monthly"
              ? sub.billingCycle
              : null,
          billingProvider: sub?.billingProvider || null,
          revenuecatStore: sub?.revenuecatStore || null,
          status: sub?.status || null,
          daysRemaining: sub?.daysRemaining ?? null,
          hadPriorSubscription,
        };
        setEntitlement(nextEnt);
        await setSyncMeta("cached_entitlement_json", JSON.stringify(nextEnt)).catch(() => {});
        return nextEnt;
      }
    } catch {
      // Keep cached entitlement when offline
    }
    return null;
  }, []);

  /**
   * Polls /api/billing/status briefly after an App Store / Play Store purchase so
   * the RevenueCat server-to-server webhook (~1-3s) has time to update Postgres.
   */
  const syncBillingAfterPurchase = useCallback(async (): Promise<MobileEntitlement | null> => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const ent = await refreshBilling();
      if (ent?.hasAccess) {
        return ent;
      }
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    }
    return refreshBilling();
  }, [refreshBilling]);

  const triggerSync = useCallback(async (): Promise<SyncRunSummary | null> => {
    if (isSyncing) return null;
    setIsSyncing(true);
    try {
      const summary = await syncWithServer();
      setPendingCount(summary.pendingRemaining);
      setLastSyncedAt(summary.lastSyncedAt);
      setSyncVersion((v) => v + 1);
      await refreshBilling();
      return summary;
    } catch {
      return null;
    } finally {
      setIsSyncing(false);
    }
  }, [isSyncing, refreshBilling]);

  // Bootstrap existing Bearer token on app launch (supports true offline cold-start via cached SQLite profile)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getStoredToken();
        if (token) {
          // 1. Immediately hydrate cached user & entitlement from SQLite so Airplane Mode works seamlessly
          const [cachedUserRaw, cachedEntRaw] = await Promise.all([
            getSyncMeta("cached_user_json"),
            getSyncMeta("cached_entitlement_json"),
          ]);
          if (active && cachedUserRaw) {
            try {
              setUser(JSON.parse(cachedUserRaw) as MobileUser);
            } catch {
              // Ignore malformed cache
            }
          }
          if (active && cachedEntRaw) {
            try {
              setEntitlement(JSON.parse(cachedEntRaw) as MobileEntitlement);
            } catch {
              // Ignore malformed cache
            }
          }

          // 2. Refresh live session when online (only invalidate if server explicitly rejects token)
          const me = await apiFetch<{ user: MobileUser | null }>("/api/auth/me");
          if (active && me.ok && me.data?.user) {
            setUser(me.data.user);
            await setSyncMeta("cached_user_json", JSON.stringify(me.data.user)).catch(() => {});
            initRevenueCat(me.data.user.id, {
              email: me.data.user.email,
              name: me.data.user.name,
            }).catch(() => {});
            getPushPreferenceEnabled()
              .then((enabled) => {
                if (enabled) {
                  return registerForPushNotificationsAsync({ requestPermission: false });
                }
                return undefined;
              })
              .catch(() => {});
            await refreshBilling();
            await triggerSync();
          } else if (active && (me.status === 401 || (me.ok && me.data?.user === null))) {
            await saveStoredToken(null);
            await clearLocalUserData();
            setUser(null);
            setEntitlement(null);
          }
        }
      } catch {
        // Offline boot: keep hydrated SQLite user & local data active
      } finally {
        if (active) {
          await refreshLocalCounters();
          setIsLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-sync whenever network connectivity returns
  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      const connected = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline((prev) => {
        if (!prev && connected && user) {
          triggerSync().catch(() => {});
        }
        return connected;
      });
    });
    return () => unsub();
  }, [user, triggerSync]);

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{ user: MobileUser; sessionToken?: string }>("/api/auth/login", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email, password, client: "mobile" }),
    });
    if (!res.ok || !res.data.sessionToken) {
      return { ok: false, error: res.error || "Sign in failed." };
    }
    await saveStoredToken(res.data.sessionToken);
    setUser(res.data.user);
    await setSyncMeta("cached_user_json", JSON.stringify(res.data.user)).catch(() => {});
    initRevenueCat(res.data.user.id, {
      email: res.data.user.email,
      name: res.data.user.name,
    }).catch(() => {});
    registerForPushNotificationsAsync({ requestPermission: true }).catch(() => {});
    await refreshBilling();
    await triggerSync();
    return { ok: true };
  };

  const signup = async (params: {
    name: string;
    email: string;
    password: string;
    companyName?: string;
    currency?: string;
  }) => {
    const res = await apiFetch<{ user: MobileUser; sessionToken?: string }>("/api/auth/signup", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ ...params, client: "mobile" }),
    });
    if (!res.ok || !res.data.sessionToken) {
      return { ok: false, error: res.error || "Sign up failed." };
    }
    await saveStoredToken(res.data.sessionToken);
    setUser(res.data.user);
    await setSyncMeta("cached_user_json", JSON.stringify(res.data.user)).catch(() => {});
    initRevenueCat(res.data.user.id, {
      email: res.data.user.email,
      name: res.data.user.name,
    }).catch(() => {});
    registerForPushNotificationsAsync({ requestPermission: true }).catch(() => {});
    await refreshBilling();
    await triggerSync();
    return { ok: true };
  };

  const logout = async () => {
    await unregisterPushTokenAsync().catch(() => {});
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore offline logout error
    }
    await logoutRevenueCat().catch(() => {});
    clearMemoryPayrollUnlockToken();
    await saveStoredToken(null);
    await clearLocalUserData();
    setUser(null);
    setEntitlement(null);
    setPendingCount(0);
    setLastSyncedAt(null);
  };

  const deleteAccount = async (password: string) => {
    await unregisterPushTokenAsync().catch(() => {});
    const res = await apiFetch<{ success?: boolean; error?: string }>("/api/auth/account", {
      method: "POST",
      body: JSON.stringify({ password, confirmation: "DELETE" }),
    });
    if (!res.ok) {
      return { ok: false, error: res.error || "Could not delete account." };
    }
    await logoutRevenueCat().catch(() => {});
    clearMemoryPayrollUnlockToken();
    await saveStoredToken(null);
    await clearLocalUserData();
    setUser(null);
    setEntitlement(null);
    setPendingCount(0);
    setLastSyncedAt(null);
    return { ok: true };
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        entitlement,
        isLoading,
        isOnline,
        isSyncing,
        pendingCount,
        lastSyncedAt,
        syncVersion,
        login,
        signup,
        logout,
        deleteAccount,
        triggerSync,
        refreshUser,
        refreshBilling,
        syncBillingAfterPurchase,
        refreshLocalCounters,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
