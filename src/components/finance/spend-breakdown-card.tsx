import React, { useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { Plus, RotateCcw, Tag, Trash2, X } from "lucide-react-native";
import type { LocalExpense } from "@/lib/db";
import {
  convertCurrencyAmount,
  formatMoney,
  parseExpenseAmount,
  slugifyCategory,
  type ExpenseCategoryDef,
} from "@/lib/finance-types";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  GlassPill,
} from "@/components/liquid-glass";

interface SpendBreakdownCardProps {
  expenses: LocalExpense[];
  categories: ExpenseCategoryDef[];
  hiddenCount: number;
  baseCurrency: string;
  selectedCategoryId: string | null;
  onSelectCategory: (categoryId: string | null) => void;
  onAddCategory: (label: string) => Promise<ExpenseCategoryDef | null>;
  onDeleteCategory: (categoryId: string) => Promise<void>;
  onRestoreDefaults: () => Promise<void>;
}

export function SpendBreakdownCard({
  expenses,
  categories,
  hiddenCount,
  baseCurrency,
  selectedCategoryId,
  onSelectCategory,
  onAddCategory,
  onDeleteCategory,
  onRestoreDefaults,
}: SpendBreakdownCardProps) {
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [manageMode, setManageMode] = useState(false);

  const breakdown = useMemo(() => {
    const totalsBySlug: Record<string, number> = {};
    const countsBySlug: Record<string, number> = {};
    let totalSpend = 0;

    for (const exp of expenses) {
      const slug = slugifyCategory(exp.category || "operations");
      const converted = convertCurrencyAmount(
        parseExpenseAmount(exp.amount),
        exp.currency || baseCurrency,
        baseCurrency
      );
      totalsBySlug[slug] = (totalsBySlug[slug] || 0) + converted;
      countsBySlug[slug] = (countsBySlug[slug] || 0) + 1;
      totalSpend += converted;
    }

    const rows = categories.map((cat) => {
      const amount = totalsBySlug[cat.id] || 0;
      const count = countsBySlug[cat.id] || 0;
      const sharePct = totalSpend > 0 ? (amount / totalSpend) * 100 : 0;
      return {
        ...cat,
        amount,
        count,
        sharePct,
      };
    });

    return { totalSpend, rows };
  }, [baseCurrency, categories, expenses]);

  const handleCreateCategory = async () => {
    const trimmed = newLabel.trim();
    if (!trimmed) return;
    await onAddCategory(trimmed);
    setNewLabel("");
    setAdding(false);
  };

  const confirmDelete = (cat: ExpenseCategoryDef) => {
    Alert.alert(
      `Remove "${cat.label}"?`,
      "Existing expenses stay intact. You can restore hidden categories at any time.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            if (selectedCategoryId === cat.id) {
              onSelectCategory(null);
            }
            await onDeleteCategory(cat.id);
          },
        },
      ]
    );
  };

  return (
    <GlassCard radius={22} style={styles.card}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={styles.titleRow}>
            <Tag size={14} color={GlassColors.accent} />
            <Text style={styles.title}>Spend Breakdown</Text>
          </View>
          <Text style={styles.totalValue}>
            {formatMoney(breakdown.totalSpend, baseCurrency)}
          </Text>
          <Text style={styles.subText}>
            {expenses.length} expense{expenses.length === 1 ? "" : "s"} · Tap a category to filter
          </Text>
        </View>

        <View style={styles.headerActions}>
          {hiddenCount > 0 ? (
            <GlassPill
              variant="warning"
              onPress={() => {
                void onRestoreDefaults();
              }}
              style={styles.smallPill}
            >
              <RotateCcw size={12} color={GlassColors.warning} />
              <Text style={styles.restoreText}>Restore ({hiddenCount})</Text>
            </GlassPill>
          ) : null}
          <GlassPill
            variant={adding ? "accent" : "regular"}
            onPress={() => setAdding((v) => !v)}
            style={styles.smallPill}
          >
            {adding ? (
              <X size={13} color={GlassColors.accent} />
            ) : (
              <Plus size={13} color={GlassColors.text} />
            )}
            <Text style={styles.actionText}>{adding ? "Close" : "Category"}</Text>
          </GlassPill>
        </View>
      </View>

      {adding ? (
        <View style={styles.addRow}>
          <GlassInput
            value={newLabel}
            onChangeText={setNewLabel}
            placeholder="New category (e.g. Fuel, Marketing)"
            style={{ flex: 1, paddingVertical: 10 }}
            returnKeyType="done"
            onSubmitEditing={() => {
              void handleCreateCategory();
            }}
          />
          <GlassButton
            onPress={() => {
              void handleCreateCategory();
            }}
            style={styles.addSaveBtn}
          >
            <Text style={styles.addSaveText}>Add</Text>
          </GlassButton>
        </View>
      ) : null}

      <View style={styles.rowsWrap}>
        {breakdown.rows.map((row) => {
          const isSelected = selectedCategoryId === row.id;
          return (
            <Pressable
              key={row.id}
              onPress={() => onSelectCategory(isSelected ? null : row.id)}
              style={[styles.catRow, isSelected && styles.catRowActive]}
            >
              <View style={styles.catTopRow}>
                <View style={styles.catLabelWrap}>
                  <View style={[styles.dot, { backgroundColor: row.color }]} />
                  <Text style={styles.catLabel} numberOfLines={1}>
                    {row.label}
                  </Text>
                  <Text style={styles.catCount}>({row.count})</Text>
                </View>

                <View style={styles.catRight}>
                  <Text style={styles.catAmount}>
                    {formatMoney(row.amount, baseCurrency)}
                  </Text>
                  {manageMode ? (
                    <Pressable
                      onPress={() => confirmDelete(row)}
                      hitSlop={10}
                      style={styles.deleteBtn}
                    >
                      <Trash2 size={13} color={GlassColors.danger} />
                    </Pressable>
                  ) : null}
                </View>
              </View>

              <View style={styles.barTrack}>
                <View
                  style={[
                    styles.barFill,
                    {
                      backgroundColor: row.color,
                      width: `${Math.min(100, Math.max(row.amount > 0 ? 4 : 0, row.sharePct))}%`,
                    },
                  ]}
                />
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.footerRow}>
        {selectedCategoryId ? (
          <Pressable onPress={() => onSelectCategory(null)}>
            <Text style={styles.clearFilterText}>Clear category filter</Text>
          </Pressable>
        ) : (
          <Text style={styles.footerHint}>Synced with Log Expense modal</Text>
        )}

        <Pressable onPress={() => setManageMode((m) => !m)} hitSlop={8}>
          <Text style={styles.manageLink}>
            {manageMode ? "Done Editing" : "Manage Categories"}
          </Text>
        </Pressable>
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    gap: 12,
    marginBottom: 4,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  title: {
    color: GlassColors.textSecondary,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  totalValue: {
    color: GlassColors.text,
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.4,
    marginTop: 2,
  },
  subText: {
    color: GlassColors.textMuted,
    fontSize: 11.5,
    marginTop: 1,
  },
  headerActions: {
    alignItems: "flex-end",
    gap: 6,
  },
  smallPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  actionText: {
    color: GlassColors.text,
    fontSize: 11.5,
    fontWeight: "700",
  },
  restoreText: {
    color: GlassColors.warning,
    fontSize: 11,
    fontWeight: "700",
  },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  addSaveBtn: {
    paddingVertical: 11,
    paddingHorizontal: 16,
  },
  addSaveText: {
    color: GlassColors.accentDark,
    fontSize: 13,
    fontWeight: "800",
  },
  rowsWrap: {
    gap: 8,
  },
  catRow: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.07)",
    gap: 6,
  },
  catRowActive: {
    backgroundColor: "rgba(250, 204, 21, 0.1)",
    borderColor: "rgba(250, 204, 21, 0.4)",
  },
  catTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  catLabelWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minWidth: 0,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  catLabel: {
    color: GlassColors.text,
    fontSize: 13,
    fontWeight: "700",
    flexShrink: 1,
  },
  catCount: {
    color: GlassColors.textMuted,
    fontSize: 11,
  },
  catRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  catAmount: {
    color: GlassColors.text,
    fontSize: 12.5,
    fontWeight: "700",
  },
  deleteBtn: {
    width: 24,
    height: 24,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(239, 68, 68, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(252, 165, 165, 0.28)",
  },
  barTrack: {
    height: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    borderRadius: 999,
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 2,
  },
  footerHint: {
    color: GlassColors.textMuted,
    fontSize: 11,
  },
  clearFilterText: {
    color: GlassColors.accent,
    fontSize: 11.5,
    fontWeight: "700",
  },
  manageLink: {
    color: GlassColors.sky,
    fontSize: 11.5,
    fontWeight: "700",
  },
});
