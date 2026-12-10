import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Plus, Minus, ShoppingCart, CheckCircle2, X, Pencil, Trash2, Tag } from "lucide-react-native";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  deleteLocalRecord,
  listLocalClients,
  listLocalProducts,
  type LocalClient,
  type LocalProduct,
} from "@/lib/db";
import { enqueueOfflinePosSale, enqueueOfflineProductCreate } from "@/lib/sync";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassInput,
  GlassPill,
  GlassSheet,
  LiquidScreen,
  SUPPORTS_NATIVE_LIQUID_GLASS,
  useLiquidTabBottomPadding,
} from "@/components/liquid-glass";

export default function PosScreen() {
  const insets = useSafeAreaInsets();
  const listBottomPad = useLiquidTabBottomPadding();
  const { user, isOnline, syncVersion, triggerSync, refreshLocalCounters } = useAuth();
  const [products, setProducts] = useState<LocalProduct[]>([]);
  const [clients, setClients] = useState<LocalClient[]>([]);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [customItems, setCustomItems] = useState<
    Array<{ id: string; description: string; unitPrice: number; quantity: number }>
  >([]);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customDesc, setCustomDesc] = useState("");
  const [customPrice, setCustomPrice] = useState("");
  const [customerName, setCustomerName] = useState("Walk-in Customer");
  const [rail, setRail] = useState<"Cash" | "Mobile Money" | "Card">("Cash");
  const [saving, setSaving] = useState(false);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<LocalProduct | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [prodName, setProdName] = useState("");
  const [prodSku, setProdSku] = useState("");
  const [prodPrice, setProdPrice] = useState("");
  const [prodStock, setProdStock] = useState("10");

  useEffect(() => {
    Promise.all([listLocalProducts(), listLocalClients()])
      .then(([prods, clis]) => {
        setProducts(prods);
        setClients(clis);
      })
      .catch(() => {});
  }, [syncVersion]);

  const filtered = products.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.sku || "").toLowerCase().includes(search.toLowerCase())
  );

  const adjustQty = (id: string, delta: number) => {
    setCart((prev) => {
      const next = (prev[id] || 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  };

  const cartItems = [
    ...Object.entries(cart)
      .map(([id, qty]) => {
        const prod = products.find((p) => p.id === id);
        if (!prod) return null;
        return {
          productId: prod.id,
          description: prod.name,
          quantity: qty,
          unitPrice: Number(prod.unit_price || 0),
          currency: prod.currency || user?.baseCurrency || "USD",
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    ...customItems.map((c) => ({
      description: c.description,
      quantity: c.quantity,
      unitPrice: c.unitPrice,
      currency: user?.baseCurrency || "USD",
    })),
  ];

  const handleAddCustomItem = () => {
    const numPrice = Number(customPrice.replace(/[^0-9.]/g, ""));
    if (!customDesc.trim() || !Number.isFinite(numPrice) || numPrice <= 0) {
      Alert.alert("Required", "Enter an item description and valid price > 0.");
      return;
    }
    setCustomItems((prev) => [
      ...prev,
      {
        id: `custom_${Date.now()}`,
        description: customDesc.trim(),
        unitPrice: numPrice,
        quantity: 1,
      },
    ]);
    setCustomDesc("");
    setCustomPrice("");
    setCustomModalOpen(false);
  };

  const cartTotal = cartItems.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const currency = cartItems[0]?.currency || user?.baseCurrency || "USD";

  const handleCompleteSale = async () => {
    if (cartItems.length === 0) return;
    setSaving(true);
    try {
      const sale = await enqueueOfflinePosSale({
        clientName: customerName.trim() || "Walk-in Customer",
        currency,
        rail,
        items: cartItems,
      });
      setCart({});
      setCustomItems([]);
      await refreshLocalCounters();
      if (isOnline) {
        triggerSync().catch(() => {});
      }
      const receiptSummary = `Receipt ${sale.receiptNumber}\nCustomer: ${
        customerName.trim() || "Walk-in Customer"
      }\nTotal: ${currency} ${sale.totalAmount.toLocaleString()}\nMethod: ${rail}\nItems:\n${cartItems
        .map((i) => `• ${i.quantity}x ${i.description} (${currency} ${(i.quantity * i.unitPrice).toLocaleString()})`)
        .join("\n")}\nIssued via DoneAsap`;

      Alert.alert(
        "Sale Recorded",
        `${sale.receiptNumber} (${currency} ${sale.totalAmount.toLocaleString()}) saved${
          isOnline ? " and syncing to DoneAsap." : " locally — will auto-sync when online."
        }`,
        [
          {
            text: "Share Receipt",
            onPress: () => {
              void Share.share({
                title: `Receipt ${sale.receiptNumber}`,
                message: receiptSummary,
              });
            },
          },
          { text: "Done", style: "cancel" },
        ]
      );
    } catch (e: any) {
      if (__DEV__) {
        console.warn("Sale recording error:", e);
      }
      Alert.alert("Sale Error", "Could not record sale. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddProduct = async () => {
    const numPrice = Number(prodPrice.replace(/[^0-9.]/g, ""));
    const numStock = Number(prodStock.replace(/[^0-9]/g, "")) || 0;
    if (!prodName.trim() || !Number.isFinite(numPrice) || numPrice <= 0) {
      Alert.alert("Required", "Enter product name and unit price > 0.");
      return;
    }
    await enqueueOfflineProductCreate({
      name: prodName.trim(),
      sku: prodSku.trim() || undefined,
      unitPrice: numPrice,
      currency: user?.baseCurrency || "USD",
      stockQuantity: numStock,
    });
    setProdName("");
    setProdSku("");
    setProdPrice("");
    setProdStock("10");
    setAddModalOpen(false);
    await refreshLocalCounters();
    if (isOnline) {
      triggerSync().catch(() => {});
    }
  };

  const openNewProduct = () => {
    setEditingProduct(null);
    setProdName("");
    setProdSku("");
    setProdPrice("");
    setProdStock("10");
    setAddModalOpen(true);
  };

  const openEditProduct = (prod: LocalProduct) => {
    setEditingProduct(prod);
    setProdName(prod.name || "");
    setProdSku(prod.sku || "");
    setProdPrice(String(prod.unit_price ?? ""));
    setProdStock(String(prod.stock_quantity ?? 0));
    setAddModalOpen(true);
  };

  const handleSaveProduct = async () => {
    if (!editingProduct) {
      await handleAddProduct();
      return;
    }
    const numPrice = Number(prodPrice.replace(/[^0-9.]/g, ""));
    const numStock = Number(prodStock.replace(/[^0-9]/g, "")) || 0;
    if (!prodName.trim() || !Number.isFinite(numPrice) || numPrice <= 0) {
      Alert.alert("Required", "Enter product name and unit price > 0.");
      return;
    }
    if (!isOnline) {
      Alert.alert("Offline", "Reconnect to edit synced products.");
      return;
    }
    if (editingProduct.id.startsWith("local_")) {
      Alert.alert("Sync Required", "Tap Sync first so this offline product gets a cloud ID.");
      return;
    }
    setSavingProduct(true);
    try {
      const res = await apiFetch(`/api/products/${editingProduct.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: prodName.trim(),
          sku: prodSku.trim() || undefined,
          unitPrice: numPrice,
          stockQuantity: numStock,
        }),
      });
      if (!res.ok) {
        Alert.alert("Update Failed", res.error || "Could not update product.");
        return;
      }
      setAddModalOpen(false);
      setEditingProduct(null);
      await triggerSync().catch(() => {});
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = () => {
    if (!editingProduct) return;
    Alert.alert(
      `Delete ${editingProduct.name}?`,
      "This permanently removes the product from your catalog.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            if (!editingProduct.id.startsWith("local_")) {
              if (!isOnline) {
                Alert.alert("Offline", "Reconnect to delete synced products.");
                return;
              }
              setSavingProduct(true);
              const res = await apiFetch(`/api/products/${editingProduct.id}`, {
                method: "DELETE",
              });
              setSavingProduct(false);
              if (!res.ok) {
                Alert.alert("Delete Failed", res.error || "Could not delete product.");
                return;
              }
            }
            await deleteLocalRecord("products", editingProduct.id);
            setAddModalOpen(false);
            setEditingProduct(null);
            await refreshLocalCounters();
          },
        },
      ]
    );
  };

  const cartBottomMargin = SUPPORTS_NATIVE_LIQUID_GLASS
    ? 12
    : Math.max(insets.bottom, 10) + 74;

  return (
    <LiquidScreen edges={["top"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <View style={styles.header}>
          <View style={styles.headerRow}>
            <View style={styles.headerTextWrap}>
              <Text style={styles.title} numberOfLines={1}>
                Walk-in POS &amp; Stock
              </Text>
              <Text style={styles.subtitle} numberOfLines={2}>
                Works 100% offline · Stock updates automatically on sync
              </Text>
            </View>
            <View style={{ flexDirection: "row", gap: 6, flexShrink: 0 }}>
              <GlassPill
                onPress={() => setCustomModalOpen(true)}
                style={styles.addPill}
              >
                <Tag size={13} color={GlassColors.text} />
                <Text style={[styles.addBtnText, { color: GlassColors.text }]}>Custom</Text>
              </GlassPill>
              <GlassPill
                variant="accent"
                onPress={openNewProduct}
                style={styles.addPill}
              >
                <Plus size={15} color={GlassColors.accent} />
                <Text style={styles.addBtnText}>Product</Text>
              </GlassPill>
            </View>
          </View>
          <GlassInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search products or SKU..."
            style={styles.search}
          />
        </View>

        <FlatList
          style={{ flex: 1 }}
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: cartItems.length > 0 ? 12 : listBottomPad,
          }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
              <Text style={styles.emptyText}>
                No local products yet. Add products in DoneAsap Web and tap Sync Now on Dashboard.
              </Text>
            </GlassCard>
          }
          renderItem={({ item }) => {
            const qty = cart[item.id] || 0;
            const isLow = item.track_inventory === 1 && item.stock_quantity <= item.low_stock_threshold;
            return (
              <GlassCard radius={20} style={styles.prodCard}>
                <Pressable
                  onPress={() => openEditProduct(item)}
                  style={{ flex: 1, minWidth: 0 }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={styles.prodName} numberOfLines={2}>
                      {item.name}
                    </Text>
                    <Pencil size={11} color={GlassColors.textMuted} />
                  </View>
                  <Text style={styles.prodMeta} numberOfLines={1}>
                    {item.currency} {Number(item.unit_price).toLocaleString()} ·{" "}
                    <Text style={{ color: isLow ? "#F87171" : GlassColors.success }}>
                      {item.track_inventory ? `${item.stock_quantity} in stock` : "Service"}
                    </Text>
                  </Text>
                </Pressable>
                <View style={styles.qtyControls}>
                  {qty > 0 ? (
                    <>
                      <Pressable onPress={() => adjustQty(item.id, -1)} style={styles.qtyBtn}>
                        <Minus size={14} color={GlassColors.text} />
                      </Pressable>
                      <Text style={styles.qtyVal}>{qty}</Text>
                    </>
                  ) : null}
                  <Pressable onPress={() => adjustQty(item.id, 1)} style={styles.qtyBtnAdd}>
                    <Plus size={14} color={GlassColors.accentDark} />
                  </Pressable>
                </View>
              </GlassCard>
            );
          }}
        />

        {cartItems.length > 0 ? (
          <GlassCard
            variant="elevated"
            radius={26}
            style={[styles.cartDrawer, { marginBottom: cartBottomMargin }]}
          >
            <View style={styles.railRow}>
              {(["Cash", "Mobile Money", "Card"] as const).map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setRail(r)}
                  style={[styles.railChip, rail === r && styles.railChipActive]}
                >
                  <Text
                    style={[styles.railText, rail === r && styles.railTextActive]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {r}
                  </Text>
                </Pressable>
              ))}
            </View>
            {clients.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.clientChipsRow}
              >
                <Pressable
                  onPress={() => setCustomerName("Walk-in Customer")}
                  style={[
                    styles.clientChip,
                    customerName === "Walk-in Customer" && styles.clientChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.clientChipText,
                      customerName === "Walk-in Customer" && styles.clientChipTextActive,
                    ]}
                  >
                    Walk-in
                  </Text>
                </Pressable>
                {clients.slice(0, 12).map((c) => {
                  const active = customerName === c.name;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => setCustomerName(c.name)}
                      style={[styles.clientChip, active && styles.clientChipActive]}
                    >
                      <Text
                        style={[styles.clientChipText, active && styles.clientChipTextActive]}
                        numberOfLines={1}
                      >
                        {c.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}
            {customItems.length > 0 ? (
              <View style={styles.customSummaryRow}>
                <Text style={styles.customSummaryText} numberOfLines={1}>
                  +{customItems.length} custom item{customItems.length === 1 ? "" : "s"} in cart
                </Text>
                <Pressable onPress={() => setCustomItems([])}>
                  <Text style={styles.clearCustomText}>Clear</Text>
                </Pressable>
              </View>
            ) : null}
            <GlassInput
              value={customerName}
              onChangeText={setCustomerName}
              placeholder="Customer name"
              style={styles.customerInput}
            />
            <GlassButton onPress={handleCompleteSale} disabled={saving}>
              <ShoppingCart size={16} color={GlassColors.accentDark} />
              <Text
                style={styles.checkoutText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                Complete Sale · {currency} {cartTotal.toLocaleString()}
              </Text>
              <CheckCircle2 size={16} color={GlassColors.accentDark} />
            </GlassButton>
          </GlassCard>
        ) : null}
      </KeyboardAvoidingView>

      <Modal
        visible={addModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAddModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingProduct ? "Edit Product & Stock" : "Add Product (Offline-Ready)"}
              </Text>
              <GlassPill
                onPress={() => {
                  setAddModalOpen(false);
                  setEditingProduct(null);
                }}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 12, paddingBottom: 4 }}
            >
              <GlassInput
                value={prodName}
                onChangeText={setProdName}
                placeholder="Product / Item Name *"
              />
              <GlassInput
                value={prodSku}
                onChangeText={setProdSku}
                placeholder="SKU / Barcode (optional)"
              />
              <GlassInput
                value={prodPrice}
                onChangeText={setProdPrice}
                placeholder={`Unit Price (${user?.baseCurrency || "USD"}) *`}
                keyboardType="decimal-pad"
              />
              <GlassInput
                value={prodStock}
                onChangeText={setProdStock}
                placeholder="Stock Quantity"
                keyboardType="number-pad"
              />
              <GlassButton
                onPress={handleSaveProduct}
                disabled={savingProduct}
                style={{ marginTop: 4 }}
              >
                {savingProduct ? (
                  <ActivityIndicator color={GlassColors.accentDark} />
                ) : (
                  <Text style={styles.checkoutText}>
                    {editingProduct ? "Save Changes" : "Save Product"}
                  </Text>
                )}
              </GlassButton>
              {editingProduct ? (
                <GlassButton
                  variant="danger"
                  onPress={handleDeleteProduct}
                  disabled={savingProduct}
                >
                  <Trash2 size={15} color={GlassColors.danger} />
                  <Text style={styles.deleteBtnText}>Delete Product</Text>
                </GlassButton>
              ) : null}
            </ScrollView>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>
      {/* Add Custom One-Off POS Line Item Modal */}
      <Modal
        visible={customModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCustomModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Custom Sale Item</Text>
              <GlassPill onPress={() => setCustomModalOpen(false)} style={styles.closePill}>
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>
            <GlassInput
              value={customDesc}
              onChangeText={setCustomDesc}
              placeholder="Item or service description *"
            />
            <GlassInput
              value={customPrice}
              onChangeText={setCustomPrice}
              placeholder={`Price (${user?.baseCurrency || "USD"}) *`}
              keyboardType="decimal-pad"
            />
            <GlassButton onPress={handleAddCustomItem}>
              <Text style={styles.checkoutText}>Add to Cart</Text>
            </GlassButton>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>
    </LiquidScreen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  headerTextWrap: { flex: 1, minWidth: 0 },
  title: { color: GlassColors.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 12, marginTop: 2 },
  addPill: { paddingHorizontal: 13, paddingVertical: 8, flexShrink: 0 },
  addBtnText: { color: GlassColors.accent, fontSize: 12.5, fontWeight: "800" },
  search: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 11 },
  emptyBox: { padding: 20, marginTop: 8 },
  emptyText: { color: GlassColors.textSecondary, fontSize: 13, lineHeight: 19 },
  prodCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 15,
    marginBottom: 9,
  },
  prodName: { color: GlassColors.text, fontSize: 14.5, fontWeight: "700", flexShrink: 1 },
  deleteBtnText: { color: GlassColors.danger, fontSize: 14, fontWeight: "700" },
  clientChipsRow: { gap: 6, paddingVertical: 2 },
  clientChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  clientChipActive: { backgroundColor: GlassColors.accent, borderColor: GlassColors.accent },
  clientChipText: { color: GlassColors.textSecondary, fontSize: 11, fontWeight: "700" },
  clientChipTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  customSummaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 2,
  },
  customSummaryText: { color: GlassColors.accent, fontSize: 11.5, fontWeight: "700" },
  clearCustomText: { color: GlassColors.danger, fontSize: 11.5, fontWeight: "700" },
  prodMeta: { color: GlassColors.textSecondary, fontSize: 12, marginTop: 3 },
  qtyControls: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 },
  qtyBtn: {
    width: 32,
    height: 32,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  qtyBtnAdd: {
    width: 32,
    height: 32,
    borderRadius: 999,
    backgroundColor: GlassColors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  qtyVal: { color: GlassColors.text, fontSize: 14, fontWeight: "800", minWidth: 18, textAlign: "center" },
  cartDrawer: {
    marginHorizontal: 12,
    marginTop: 6,
    padding: 14,
    gap: 10,
  },
  railRow: { flexDirection: "row", gap: 6 },
  railChip: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
    alignItems: "center",
  },
  railChipActive: {
    backgroundColor: "rgba(250, 204, 21, 0.18)",
    borderColor: "rgba(250, 204, 21, 0.55)",
  },
  railText: { color: GlassColors.textSecondary, fontSize: 12, fontWeight: "700" },
  railTextActive: { color: GlassColors.accent },
  customerInput: { paddingVertical: 10, borderRadius: 14 },
  checkoutText: { color: GlassColors.accentDark, fontSize: 14, fontWeight: "800", flexShrink: 1 },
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
  modalTitle: { color: GlassColors.text, fontSize: 18, fontWeight: "800", flex: 1 },
  closePill: { width: 32, height: 32, paddingHorizontal: 0, paddingVertical: 0 },
});
