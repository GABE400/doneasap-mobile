import { useCallback, useEffect, useMemo, useState } from "react";
import { getSyncMeta, setSyncMeta, type LocalExpense } from "./db";
import {
  CUSTOM_CATEGORY_COLORS,
  DEFAULT_EXPENSE_CATEGORIES,
  formatCategoryLabel,
  slugifyCategory,
  type ExpenseCategoryDef,
} from "./finance-types";

const CUSTOM_CATS_META_KEY = "doneasap_custom_expense_categories";
const HIDDEN_CATS_META_KEY = "doneasap_hidden_expense_categories";

export function useExpenseCategories(expenses: LocalExpense[]) {
  const [customCategories, setCustomCategories] = useState<ExpenseCategoryDef[]>([]);
  const [hiddenCategoryIds, setHiddenCategoryIds] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      getSyncMeta(CUSTOM_CATS_META_KEY),
      getSyncMeta(HIDDEN_CATS_META_KEY),
    ])
      .then(([rawCustom, rawHidden]) => {
        if (!active) return;
        if (rawCustom) {
          try {
            const parsed = JSON.parse(rawCustom);
            if (Array.isArray(parsed)) {
              setCustomCategories(
                parsed
                  .filter((c) => c && typeof c.id === "string" && typeof c.label === "string")
                  .map((c, idx) => ({
                    id: slugifyCategory(c.id),
                    label: String(c.label).trim(),
                    color:
                      typeof c.color === "string" && c.color.startsWith("#")
                        ? c.color
                        : CUSTOM_CATEGORY_COLORS[idx % CUSTOM_CATEGORY_COLORS.length],
                    isCustom: true,
                  }))
              );
            }
          } catch {
            // Ignore malformed cache
          }
        }
        if (rawHidden) {
          try {
            const parsed = JSON.parse(rawHidden);
            if (Array.isArray(parsed)) {
              setHiddenCategoryIds(
                parsed
                  .filter((id) => typeof id === "string")
                  .map((id) => slugifyCategory(id))
              );
            }
          } catch {
            // Ignore malformed cache
          }
        }
      })
      .finally(() => {
        if (active) setLoaded(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const persistCustom = useCallback(async (next: ExpenseCategoryDef[]) => {
    setCustomCategories(next);
    await setSyncMeta(CUSTOM_CATS_META_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const persistHidden = useCallback(async (next: string[]) => {
    setHiddenCategoryIds(next);
    await setSyncMeta(HIDDEN_CATS_META_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const hiddenSet = useMemo(() => new Set(hiddenCategoryIds), [hiddenCategoryIds]);

  const categories = useMemo<ExpenseCategoryDef[]>(() => {
    const map = new Map<string, ExpenseCategoryDef>();

    for (const def of DEFAULT_EXPENSE_CATEGORIES) {
      if (!hiddenSet.has(def.id)) {
        map.set(def.id, def);
      }
    }

    for (const custom of customCategories) {
      if (!hiddenSet.has(custom.id) && !map.has(custom.id)) {
        map.set(custom.id, custom);
      }
    }

    // Also include any category slugs present in existing expenses unless explicitly hidden
    let dynamicIdx = customCategories.length;
    for (const exp of expenses) {
      const slug = slugifyCategory(exp.category || "operations");
      if (!map.has(slug) && !hiddenSet.has(slug)) {
        const builtIn = DEFAULT_EXPENSE_CATEGORIES.find((c) => c.id === slug);
        if (builtIn) {
          map.set(slug, builtIn);
        } else {
          map.set(slug, {
            id: slug,
            label: formatCategoryLabel(slug),
            color: CUSTOM_CATEGORY_COLORS[dynamicIdx % CUSTOM_CATEGORY_COLORS.length],
            isCustom: true,
          });
          dynamicIdx += 1;
        }
      }
    }

    return Array.from(map.values());
  }, [customCategories, expenses, hiddenSet]);

  const addCategory = useCallback(
    async (rawLabel: string): Promise<ExpenseCategoryDef | null> => {
      const label = rawLabel.trim();
      if (!label) return null;
      const slug = slugifyCategory(label);

      // If it was previously hidden, unhide it
      if (hiddenSet.has(slug)) {
        const nextHidden = hiddenCategoryIds.filter((id) => id !== slug);
        await persistHidden(nextHidden);
      }

      const builtIn = DEFAULT_EXPENSE_CATEGORIES.find((c) => c.id === slug);
      if (builtIn) {
        return builtIn;
      }

      const existingCustom = customCategories.find((c) => c.id === slug);
      if (existingCustom) {
        return existingCustom;
      }

      const created: ExpenseCategoryDef = {
        id: slug,
        label,
        color: CUSTOM_CATEGORY_COLORS[customCategories.length % CUSTOM_CATEGORY_COLORS.length],
        isCustom: true,
      };
      await persistCustom([...customCategories, created]);
      return created;
    },
    [customCategories, hiddenCategoryIds, hiddenSet, persistCustom, persistHidden]
  );

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      const slug = slugifyCategory(categoryId);
      const isDefault = DEFAULT_EXPENSE_CATEGORIES.some((c) => c.id === slug);

      if (customCategories.some((c) => c.id === slug)) {
        await persistCustom(customCategories.filter((c) => c.id !== slug));
      }

      if (isDefault || expenses.some((e) => slugifyCategory(e.category || "operations") === slug)) {
        if (!hiddenSet.has(slug)) {
          await persistHidden([...hiddenCategoryIds, slug]);
        }
      }
    },
    [customCategories, expenses, hiddenCategoryIds, hiddenSet, persistCustom, persistHidden]
  );

  const restoreDefaultCategories = useCallback(async () => {
    await persistHidden([]);
  }, [persistHidden]);

  return {
    categories,
    hiddenCount: hiddenCategoryIds.length,
    loaded,
    addCategory,
    deleteCategory,
    restoreDefaultCategories,
  };
}
