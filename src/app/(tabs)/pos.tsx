import React, { useEffect, useState } from "react";
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Plus, Minus, ShoppingCart, CheckCircle2, X } from "lucide-react-native";
import { useAuth } from "@/lib/auth-context";
import { listLocalProducts, type LocalProduct } from "@/lib/db";
import { enqueueOfflinePosSale, enqueueOfflineProductCreate } from "@/lib/sync";

export default function PosScreen() {
  const { user, isOnline, syncVersion, triggerSync, refreshLocalCounters } = useAuth();
  const [products, setProducts] = useState<LocalProduct[]>([]);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [customerName, setCustomerName] = useState("Walk-in Customer");
  const [rail, setRail] = useState<"Cash" | "Mobile Money" | "Card">("Cash");
  const [saving, setSaving] = useState(false);

  // Offline Add Product modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [prodName, setProdName] = useState("");
  const [prodSku, setProdSku] = useState("");
  const [prodPrice, setProdPrice] = useState("");
  const [prodStock, setProdStock] = useState("10");

  useEffect(() => {
    listLocalProducts().then(setProducts).catch(() => {});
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

  const cartItems = Object.entries(cart)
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
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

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
      await refreshLocalCounters();
      if (isOnline) {
        triggerSync().catch(() => {});
      }
      Alert.alert(
        "Sale Recorded",
        `${sale.receiptNumber} (${currency} ${sale.totalAmount.toLocaleString()}) saved locally${
          isOnline ? " and syncing to CloudHike." : " — will auto-sync when online."
        }`
      );
    } catch (e: any) {
      Alert.alert("Sale Error", e?.message || "Could not record sale.");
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

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Walk-in POS &amp; Stock</Text>
            <Text style={styles.subtitle}>
              Works 100% offline · Atomic stock deduction on sync
            </Text>
          </View>
          <Pressable onPress={() => setAddModalOpen(true)} style={styles.addBtn}>
            <Plus size={15} color="#040508" />
            <Text style={styles.addBtnText}>Product</Text>
          </Pressable>
        </View>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search products or SKU..."
          placeholderTextColor="#64748B"
          style={styles.search}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 220 }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              No local products yet. Add products in DoneAsap Web and tap Sync Now on Dashboard.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const qty = cart[item.id] || 0;
          const isLow = item.track_inventory === 1 && item.stock_quantity <= item.low_stock_threshold;
          return (
            <View style={styles.prodCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.prodName}>{item.name}</Text>
                <Text style={styles.prodMeta}>
                  {item.currency} {Number(item.unit_price).toLocaleString()} ·{" "}
                  <Text style={{ color: isLow ? "#F87171" : "#34D399" }}>
                    {item.track_inventory ? `${item.stock_quantity} in stock` : "Service"}
                  </Text>
                </Text>
              </View>
              <View style={styles.qtyControls}>
                {qty > 0 ? (
                  <>
                    <Pressable onPress={() => adjustQty(item.id, -1)} style={styles.qtyBtn}>
                      <Minus size={14} color="#F8FAFC" />
                    </Pressable>
                    <Text style={styles.qtyVal}>{qty}</Text>
                  </>
                ) : null}
                <Pressable onPress={() => adjustQty(item.id, 1)} style={styles.qtyBtnAdd}>
                  <Plus size={14} color="#040508" />
                </Pressable>
              </View>
            </View>
          );
        }}
      />

      {cartItems.length > 0 ? (
        <View style={styles.cartDrawer}>
          <View style={styles.railRow}>
            {(["Cash", "Mobile Money", "Card"] as const).map((r) => (
              <Pressable
                key={r}
                onPress={() => setRail(r)}
                style={[styles.railChip, rail === r && styles.railChipActive]}
              >
                <Text style={[styles.railText, rail === r && styles.railTextActive]}>{r}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={customerName}
            onChangeText={setCustomerName}
            placeholder="Customer name"
            placeholderTextColor="#64748B"
            style={styles.customerInput}
          />
          <Pressable
            onPress={handleCompleteSale}
            disabled={saving}
            style={styles.checkoutBtn}
          >
            <ShoppingCart size={16} color="#040508" />
            <Text style={styles.checkoutText}>
              Complete Sale · {currency} {cartTotal.toLocaleString()}
            </Text>
            <CheckCircle2 size={16} color="#040508" />
          </Pressable>
        </View>
      ) : null}
      <Modal visible={addModalOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Product (Offline-Ready)</Text>
              <Pressable onPress={() => setAddModalOpen(false)}>
                <X size={20} color="#94A3B8" />
              </Pressable>
            </View>
            <TextInput
              value={prodName}
              onChangeText={setProdName}
              placeholder="Product / Item Name *"
              placeholderTextColor="#64748B"
              style={styles.modalInput}
            />
            <TextInput
              value={prodSku}
              onChangeText={setProdSku}
              placeholder="SKU / Barcode (optional)"
              placeholderTextColor="#64748B"
              style={styles.modalInput}
            />
            <TextInput
              value={prodPrice}
              onChangeText={setProdPrice}
              placeholder={`Unit Price (${user?.baseCurrency || "USD"}) *`}
              placeholderTextColor="#64748B"
              keyboardType="decimal-pad"
              style={styles.modalInput}
            />
            <TextInput
              value={prodStock}
              onChangeText={setProdStock}
              placeholder="Opening Stock Quantity"
              placeholderTextColor="#64748B"
              keyboardType="number-pad"
              style={styles.modalInput}
            />
            <Pressable onPress={handleAddProduct} style={styles.saveProdBtn}>
              <Text style={styles.checkoutText}>Save Product</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#040508" },
  header: { padding: 16, paddingBottom: 10 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FACC15",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  addBtnText: { color: "#040508", fontSize: 12, fontWeight: "800" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#0C101A",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    gap: 12,
    borderTopWidth: 1,
    borderColor: "#1E293B",
  },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  modalTitle: { color: "#F8FAFC", fontSize: 17, fontWeight: "800" },
  modalInput: {
    backgroundColor: "#06080F",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#F8FAFC",
    fontSize: 14,
  },
  saveProdBtn: {
    backgroundColor: "#FACC15",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 4,
  },
  title: { color: "#F8FAFC", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#94A3B8", fontSize: 12, marginTop: 2, marginBottom: 12 },
  search: {
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: "#F8FAFC",
    fontSize: 14,
  },
  emptyBox: {
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 16,
    padding: 20,
    marginTop: 10,
  },
  emptyText: { color: "#94A3B8", fontSize: 13, lineHeight: 19 },
  prodCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
  },
  prodName: { color: "#F8FAFC", fontSize: 14, fontWeight: "700" },
  prodMeta: { color: "#94A3B8", fontSize: 12, marginTop: 3 },
  qtyControls: { flexDirection: "row", alignItems: "center", gap: 8 },
  qtyBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "#1E293B",
    alignItems: "center",
    justifyContent: "center",
  },
  qtyBtnAdd: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: "#FACC15",
    alignItems: "center",
    justifyContent: "center",
  },
  qtyVal: { color: "#F8FAFC", fontSize: 14, fontWeight: "800", minWidth: 18, textAlign: "center" },
  cartDrawer: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    backgroundColor: "#0C101A",
    borderWidth: 1,
    borderColor: "#334155",
    borderRadius: 20,
    padding: 14,
    gap: 10,
  },
  railRow: { flexDirection: "row", gap: 8 },
  railChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: "#06080F",
    borderWidth: 1,
    borderColor: "#1E293B",
    alignItems: "center",
  },
  railChipActive: { backgroundColor: "rgba(250,204,21,0.15)", borderColor: "#FACC15" },
  railText: { color: "#94A3B8", fontSize: 12, fontWeight: "700" },
  railTextActive: { color: "#FACC15" },
  customerInput: {
    backgroundColor: "#06080F",
    borderWidth: 1,
    borderColor: "#1E293B",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: "#F8FAFC",
    fontSize: 13,
  },
  checkoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FACC15",
    borderRadius: 14,
    paddingVertical: 14,
  },
  checkoutText: { color: "#040508", fontSize: 14, fontWeight: "800" },
});
