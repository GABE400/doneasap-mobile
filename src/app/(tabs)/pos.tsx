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
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Plus,
  Minus,
  ShoppingCart,
  CheckCircle2,
  X,
  Trash2,
  Tag,
  Receipt,
  ArrowRight,
} from "lucide-react-native";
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
import { downloadLocalReceiptPdf } from "@/lib/documents";
import {
  GlassButton,
  GlassCard,
  GlassColors,
  GlassGroup,
  GlassInput,
  GlassPill,
  GlassSheet,
  LiquidScreen,
  SUPPORTS_NATIVE_LIQUID_GLASS,
  useLiquidTabBottomPadding,
} from "@/components/liquid-glass";

interface CustomCartItem {
  id: string;
  description: string;
  unitPrice: number;
  quantity: number;
}

export default function PosScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const listBottomPad = useLiquidTabBottomPadding();
  const { user, isOnline, syncVersion, triggerSync, refreshLocalCounters } = useAuth();

  const [products, setProducts] = useState<LocalProduct[]>([]);
  const [clients, setClients] = useState<LocalClient[]>([]);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [customItems, setCustomItems] = useState<CustomCartItem[]>([]);

  // Checkout Sheet (supports BOTH Walk-in POS and CRM Customer sales)
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState("Walk-in Customer");
  const [rail, setRail] = useState<"Cash" | "Mobile Money" | "Card">("Cash");
  const [saving, setSaving] = useState(false);

  // Add / Edit Product Sheet
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<LocalProduct | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [prodName, setProdName] = useState("");
  const [prodSku, setProdSku] = useState("");
  const [prodPrice, setProdPrice] = useState("");
  const [prodStock, setProdStock] = useState("10");

  // Custom One-Off Item Sheet
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customDesc, setCustomDesc] = useState("");
  const [customPrice, setCustomPrice] = useState("");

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

  const totalItemCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  const cartTotal = cartItems.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const currency = cartItems[0]?.currency || user?.baseCurrency || "USD";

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

  const handleCompleteSale = async () => {
    if (cartItems.length === 0) return;
    setSaving(true);
    try {
      const soldItems = [...cartItems];
      const buyer = customerName.trim() || "Walk-in Customer";
      const matchedClient =
        (selectedClientId
          ? clients.find((c) => c.id === selectedClientId)
          : clients.find(
              (c) => c.name.trim().toLowerCase() === buyer.toLowerCase()
            )) || null;
      const isCrmSale = Boolean(matchedClient);
      const sale = await enqueueOfflinePosSale({
        clientName: buyer,
        clientId: matchedClient?.id || null,
        saleChannel: isCrmSale ? "crm" : "pos",
        notes: isCrmSale
          ? `Mobile POS Sale · CRM Customer (${matchedClient!.name})`
          : "Counter / Walk-in Sale (Mobile POS)",
        currency,
        rail,
        items: soldItems,
      });
      setCart({});
      setCustomItems([]);
      setSelectedClientId(null);
      setCustomerName("Walk-in Customer");
      setCheckoutOpen(false);
      await refreshLocalCounters();
      if (isOnline) {
        triggerSync().catch(() => {});
      }

      const receiptSummary = `Receipt ${sale.receiptNumber}\nCustomer: ${buyer}\nTotal: ${currency} ${sale.totalAmount.toLocaleString()}\nMethod: ${rail}\nItems:\n${soldItems
        .map((i) => `• ${i.quantity}x ${i.description} (${currency} ${(i.quantity * i.unitPrice).toLocaleString()})`)
        .join("\n")}\nIssued via DoneAsap`;

      Alert.alert(
        "Sale Complete",
        `${sale.receiptNumber} · ${currency} ${sale.totalAmount.toLocaleString()} saved${
          isOnline ? " & syncing." : " offline."
        }`,
        [
          {
            text: "Download PDF",
            onPress: () => {
              void downloadLocalReceiptPdf({
                receiptNumber: sale.receiptNumber,
                clientName: buyer,
                amount: sale.totalAmount,
                currency,
                rail,
                orgName: user?.organizationName,
                items: soldItems,
              });
            },
          },
          {
            text: "Share Text",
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
    } catch {
      Alert.alert("Sale Error", "Could not record sale. Please try again.");
    } finally {
      setSaving(false);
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
    const numPrice = Number(prodPrice.replace(/[^0-9.]/g, ""));
    const numStock = Number(prodStock.replace(/[^0-9]/g, "")) || 0;
    if (!prodName.trim() || !Number.isFinite(numPrice) || numPrice <= 0) {
      Alert.alert("Required", "Enter product name and unit price > 0.");
      return;
    }

    if (!editingProduct) {
      await enqueueOfflineProductCreate({
        name: prodName.trim(),
        sku: prodSku.trim() || undefined,
        unitPrice: numPrice,
        currency: user?.baseCurrency || "USD",
        stockQuantity: numStock,
      });
      setAddModalOpen(false);
      await refreshLocalCounters();
      if (isOnline) triggerSync().catch(() => {});
      return;
    }

    if (!isOnline || editingProduct.id.startsWith("local_")) {
      Alert.alert("Sync Required", "Connect online and sync first to edit this product.");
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

  const cartBarBottom = SUPPORTS_NATIVE_LIQUID_GLASS
    ? 14
    : Math.max(insets.bottom, 10) + 74;

  return (
    <LiquidScreen edges={["top"]}>
      {/* Clean Uncluttered Header */}
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerTextWrap}>
            <Text style={styles.title} numberOfLines={1}>
              Walk-in POS
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              Offline catalog · Tap item to edit stock
            </Text>
          </View>
          <GlassPill variant="accent" onPress={openNewProduct} style={styles.addPill}>
            <Plus size={15} color={GlassColors.accent} />
            <Text style={styles.addBtnText}>Product</Text>
          </GlassPill>
        </View>

        {/* Secondary Action Row: Custom Sale + Receipts History */}
        <GlassGroup spacing={8} style={styles.quickStrip}>
          <View style={{ flex: 1 }}>
            <GlassPill onPress={() => setCustomModalOpen(true)} style={styles.stripPill}>
              <Tag size={13} color={GlassColors.accent} />
              <Text style={styles.stripPillText} numberOfLines={1}>
                + Custom Item
              </Text>
            </GlassPill>
          </View>
          <View style={{ flex: 1 }}>
            <GlassPill onPress={() => router.push("/receipts")} style={styles.stripPill}>
              <Receipt size={13} color={GlassColors.sky} />
              <Text style={styles.stripPillText} numberOfLines={1}>
                Receipts History
              </Text>
            </GlassPill>
          </View>
        </GlassGroup>

        <GlassInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search products or SKU..."
          style={styles.search}
        />
      </View>

      {/* Catalog List */}
      <FlatList
        style={{ flex: 1 }}
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: cartItems.length > 0 ? cartBarBottom + 76 : listBottomPad,
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <GlassCard variant="clear" radius={20} style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No products yet. Tap + Product to add an item, or + Custom Item for a quick sale.
            </Text>
          </GlassCard>
        }
        renderItem={({ item }) => {
          const qty = cart[item.id] || 0;
          const isLow = item.track_inventory === 1 && item.stock_quantity <= item.low_stock_threshold;
          return (
            <GlassCard
              radius={20}
              variant={qty > 0 ? "accent" : "regular"}
              style={styles.prodCard}
            >
              <Pressable
                onPress={() => openEditProduct(item)}
                style={styles.prodInfo}
              >
                <Text style={styles.prodName} numberOfLines={1}>
                  {item.name}
                </Text>
                <View style={styles.prodMetaRow}>
                  <Text style={styles.prodPrice}>
                    {item.currency} {Number(item.unit_price).toLocaleString()}
                  </Text>
                  <View
                    style={[
                      styles.stockPill,
                      isLow ? styles.stockPillLow : styles.stockPillOk,
                    ]}
                  >
                    <Text
                      style={[
                        styles.stockPillText,
                        { color: isLow ? "#F87171" : GlassColors.success },
                      ]}
                    >
                      {item.track_inventory ? `${item.stock_quantity} left` : "Service"}
                    </Text>
                  </View>
                </View>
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

      {/* Compact Floating Cart Bar (never covers half the screen!) */}
      {cartItems.length > 0 ? (
        <View style={[styles.floatingBarWrap, { bottom: cartBarBottom }]}>
          <Pressable
            onPress={() => setCheckoutOpen(true)}
            style={({ pressed }) => [styles.floatingBar, pressed && { opacity: 0.9 }]}
          >
            <View style={styles.floatingBarLeft}>
              <View style={styles.cartBadge}>
                <ShoppingCart size={14} color={GlassColors.accentDark} />
                <Text style={styles.cartBadgeText}>{totalItemCount}</Text>
              </View>
              <View>
                <Text style={styles.floatingTotal}>
                  {currency} {cartTotal.toLocaleString()}
                </Text>
                <Text style={styles.floatingSub}>
                  {customerName === "Walk-in Customer" ? "Walk-in" : customerName} · {rail}
                </Text>
              </View>
            </View>
            <View style={styles.floatingCta}>
              <Text style={styles.floatingCtaText}>Checkout</Text>
              <ArrowRight size={15} color={GlassColors.accentDark} />
            </View>
          </Pressable>
        </View>
      ) : null}

      {/* Spacious Liquid Glass Checkout Sheet */}
      <Modal
        visible={checkoutOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!saving) setCheckoutOpen(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <GlassSheet>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Review &amp; Complete Sale</Text>
              <GlassPill
                onPress={() => !saving && setCheckoutOpen(false)}
                style={styles.closePill}
              >
                <X size={16} color={GlassColors.text} />
              </GlassPill>
            </View>

            <ScrollView
              style={{ maxHeight: 460 }}
              contentContainerStyle={{ gap: 12, paddingBottom: 6 }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* Itemized Cart Preview */}
              <GlassCard variant="clear" radius={16} style={styles.cartSummaryCard}>
                {cartItems.map((ci, idx) => (
                  <View key={`${ci.description}-${idx}`} style={styles.cartLine}>
                    <Text style={styles.cartLineText} numberOfLines={1}>
                      {ci.quantity}× {ci.description}
                    </Text>
                    <Text style={styles.cartLineAmt}>
                      {ci.currency} {(ci.quantity * ci.unitPrice).toLocaleString()}
                    </Text>
                  </View>
                ))}
                <View style={styles.cartTotalRow}>
                  <Text style={styles.cartTotalLabel}>Total Due</Text>
                  <Text style={styles.cartTotalVal}>
                    {currency} {cartTotal.toLocaleString()}
                  </Text>
                </View>
              </GlassCard>

              <Text style={styles.label}>PAYMENT METHOD</Text>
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
                    >
                      {r}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={styles.label}>CUSTOMER (WALK-IN OR CRM)</Text>
                <Text
                  style={{
                    fontSize: 10.5,
                    fontWeight: "800",
                    color: selectedClientId ? GlassColors.sky : GlassColors.accent,
                  }}
                >
                  {selectedClientId ? "CRM CUSTOMER SALE" : "POS WALK-IN SALE"}
                </Text>
              </View>
              {clients.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.clientChipsRow}
                >
                  <Pressable
                    onPress={() => {
                      setSelectedClientId(null);
                      setCustomerName("Walk-in Customer");
                    }}
                    style={[
                      styles.clientChip,
                      !selectedClientId && styles.clientChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.clientChipText,
                        !selectedClientId && styles.clientChipTextActive,
                      ]}
                    >
                      Walk-in (POS)
                    </Text>
                  </Pressable>
                  {clients.slice(0, 12).map((c) => {
                    const active = selectedClientId === c.id;
                    return (
                      <Pressable
                        key={c.id}
                        onPress={() => {
                          setSelectedClientId(c.id);
                          setCustomerName(c.name);
                        }}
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
              <GlassInput
                value={customerName}
                onChangeText={(val) => {
                  setCustomerName(val);
                  const matched = clients.find(
                    (c) => c.name.trim().toLowerCase() === val.trim().toLowerCase()
                  );
                  setSelectedClientId(matched ? matched.id : null);
                }}
                placeholder="Walk-in or CRM customer name"
              />

              <GlassButton onPress={handleCompleteSale} disabled={saving}>
                {saving ? (
                  <ActivityIndicator color={GlassColors.accentDark} />
                ) : (
                  <>
                    <CheckCircle2 size={16} color={GlassColors.accentDark} />
                    <Text style={styles.checkoutText}>
                      Complete Sale · {currency} {cartTotal.toLocaleString()}
                    </Text>
                  </>
                )}
              </GlassButton>

              <GlassButton
                variant="danger"
                onPress={() => {
                  setCart({});
                  setCustomItems([]);
                  setCheckoutOpen(false);
                }}
                disabled={saving}
                style={{ paddingVertical: 10 }}
              >
                <Trash2 size={14} color={GlassColors.danger} />
                <Text style={styles.deleteBtnText}>Clear Cart</Text>
              </GlassButton>
            </ScrollView>
          </GlassSheet>
        </KeyboardAvoidingView>
      </Modal>

      {/* Add / Edit Product Modal */}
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
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, gap: 10 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  headerTextWrap: { flex: 1, minWidth: 0 },
  title: { color: GlassColors.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.4 },
  subtitle: { color: GlassColors.textSecondary, fontSize: 12, marginTop: 2 },
  addPill: { paddingHorizontal: 14, paddingVertical: 8, flexShrink: 0 },
  addBtnText: { color: GlassColors.accent, fontSize: 12.5, fontWeight: "800" },
  quickStrip: { flexDirection: "row", gap: 8 },
  stripPill: { paddingVertical: 9, paddingHorizontal: 12, justifyContent: "center" },
  stripPillText: { color: GlassColors.text, fontSize: 12, fontWeight: "700" },
  search: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 11 },
  emptyBox: { padding: 20, marginTop: 8 },
  emptyText: { color: GlassColors.textSecondary, fontSize: 13, lineHeight: 19 },
  prodCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    marginBottom: 9,
  },
  prodInfo: { flex: 1, minWidth: 0, gap: 6 },
  prodName: { color: GlassColors.text, fontSize: 15, fontWeight: "700" },
  prodMetaRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  prodPrice: { color: GlassColors.accent, fontSize: 13.5, fontWeight: "800" },
  stockPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  stockPillOk: {
    backgroundColor: "rgba(52, 211, 153, 0.12)",
    borderColor: "rgba(52, 211, 153, 0.3)",
  },
  stockPillLow: {
    backgroundColor: "rgba(248, 113, 113, 0.14)",
    borderColor: "rgba(248, 113, 113, 0.35)",
  },
  stockPillText: { fontSize: 10.5, fontWeight: "700" },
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
  qtyVal: {
    color: GlassColors.text,
    fontSize: 14,
    fontWeight: "800",
    minWidth: 18,
    textAlign: "center",
  },
  floatingBarWrap: {
    position: "absolute",
    left: 16,
    right: 16,
  },
  floatingBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: GlassColors.accent,
    borderRadius: 999,
    paddingVertical: 11,
    paddingHorizontal: 14,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  floatingBarLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  cartBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(10, 12, 18, 0.14)",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  cartBadgeText: { color: GlassColors.accentDark, fontSize: 12.5, fontWeight: "900" },
  floatingTotal: { color: GlassColors.accentDark, fontSize: 15, fontWeight: "900" },
  floatingSub: { color: "rgba(10, 12, 18, 0.72)", fontSize: 10.5, fontWeight: "700" },
  floatingCta: { flexDirection: "row", alignItems: "center", gap: 4, paddingRight: 4 },
  floatingCtaText: { color: GlassColors.accentDark, fontSize: 13.5, fontWeight: "900" },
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
  cartSummaryCard: { padding: 13, gap: 7 },
  cartLine: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  cartLineText: { color: GlassColors.textSecondary, fontSize: 13, flex: 1 },
  cartLineAmt: { color: GlassColors.text, fontSize: 13, fontWeight: "700" },
  cartTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 8,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.1)",
  },
  cartTotalLabel: { color: GlassColors.text, fontSize: 14, fontWeight: "800" },
  cartTotalVal: { color: GlassColors.accent, fontSize: 15.5, fontWeight: "900" },
  label: { color: GlassColors.textMuted, fontSize: 10.5, fontWeight: "800", letterSpacing: 0.9 },
  railRow: { flexDirection: "row", gap: 6 },
  railChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
    alignItems: "center",
  },
  railChipActive: { backgroundColor: GlassColors.accent, borderColor: GlassColors.accent },
  railText: { color: GlassColors.textSecondary, fontSize: 12, fontWeight: "700" },
  railTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  clientChipsRow: { gap: 6, paddingVertical: 2 },
  clientChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  clientChipActive: { backgroundColor: GlassColors.accent, borderColor: GlassColors.accent },
  clientChipText: { color: GlassColors.textSecondary, fontSize: 11.5, fontWeight: "700" },
  clientChipTextActive: { color: GlassColors.accentDark, fontWeight: "800" },
  checkoutText: { color: GlassColors.accentDark, fontSize: 14.5, fontWeight: "800" },
  deleteBtnText: { color: GlassColors.danger, fontSize: 14, fontWeight: "700" },
});
