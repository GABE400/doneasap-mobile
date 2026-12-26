import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { getSyncMeta, setSyncMeta } from "@/lib/db";
import type {
  FinancialTargetRecord,
  SaveFinancialTargetInput,
} from "@/lib/finance-types";

const TARGETS_CACHE_KEY = "cached_financial_targets_json";

export function useFinancialTargets(isOnline = true) {
  const [targets, setTargets] = useState<FinancialTargetRecord[]>([]);
  const [hasAccess, setHasAccess] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadFromCache = useCallback(async () => {
    try {
      const raw = await getSyncMeta(TARGETS_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.targets)) {
        setTargets(parsed.targets);
        setHasAccess(Boolean(parsed.hasAccess ?? true));
        setCanEdit(Boolean(parsed.canEdit));
      }
    } catch {
      // Ignore malformed cache
    }
  }, []);

  const refetch = useCallback(async () => {
    if (!isOnline) {
      await loadFromCache();
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const res = await apiFetch<{
        targets?: FinancialTargetRecord[];
        canEdit?: boolean;
      }>("/api/expenses/targets");

      if (res.status === 403) {
        setTargets([]);
        setHasAccess(false);
        setCanEdit(false);
        setError(null);
        await setSyncMeta(
          TARGETS_CACHE_KEY,
          JSON.stringify({ targets: [], hasAccess: false, canEdit: false })
        ).catch(() => {});
        return;
      }

      if (!res.ok) {
        await loadFromCache();
        setError(res.error || "Failed to load financial targets");
        return;
      }

      const list = Array.isArray(res.data?.targets) ? res.data.targets : [];
      const editable = Boolean(res.data?.canEdit);
      setHasAccess(true);
      setCanEdit(editable);
      setTargets(list);
      setError(null);

      await setSyncMeta(
        TARGETS_CACHE_KEY,
        JSON.stringify({ targets: list, hasAccess: true, canEdit: editable })
      ).catch(() => {});
    } catch (err) {
      await loadFromCache();
      setError(err instanceof Error ? err.message : "Error loading financial targets");
    } finally {
      setIsLoading(false);
    }
  }, [isOnline, loadFromCache]);

  useEffect(() => {
    let active = true;
    (async () => {
      await loadFromCache();
      if (active) {
        await refetch();
      }
    })();
    return () => {
      active = false;
    };
  }, [loadFromCache, refetch]);

  const saveTarget = useCallback(
    async (payload: SaveFinancialTargetInput): Promise<FinancialTargetRecord> => {
      const res = await apiFetch<{ target?: FinancialTargetRecord }>(
        "/api/expenses/targets",
        {
          method: "PUT",
          body: JSON.stringify(payload),
        }
      );
      if (!res.ok || !res.data?.target) {
        throw new Error(res.error || "Failed to save financial target");
      }
      const saved = res.data.target;
      setTargets((prev) => {
        const next = [
          ...prev.filter((t) => t.target_year !== saved.target_year),
          saved,
        ].sort((a, b) => b.target_year - a.target_year);
        void setSyncMeta(
          TARGETS_CACHE_KEY,
          JSON.stringify({ targets: next, hasAccess: true, canEdit })
        ).catch(() => {});
        return next;
      });
      return saved;
    },
    [canEdit]
  );

  const deleteTarget = useCallback(
    async (year: number): Promise<boolean> => {
      const res = await apiFetch(`/api/expenses/targets?year=${year}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        throw new Error(res.error || "Failed to delete financial target");
      }
      setTargets((prev) => {
        const next = prev.filter((t) => t.target_year !== year);
        void setSyncMeta(
          TARGETS_CACHE_KEY,
          JSON.stringify({ targets: next, hasAccess: true, canEdit })
        ).catch(() => {});
        return next;
      });
      return true;
    },
    [canEdit]
  );

  return {
    targets,
    hasAccess,
    canEdit,
    isLoading,
    error,
    refetch,
    saveTarget,
    deleteTarget,
  };
}
