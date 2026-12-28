import { apiFetch } from "./api";
import {
  getLocalDb,
  getSyncMeta,
  setSyncMeta,
  type PendingMutationRow,
} from "./db";
import { classifyReceiptChannel, slugifyCategory, type SaleChannel } from "./finance-types";

function generateUuid(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export interface SyncRunSummary {
  pushed: number;
  pulledClients: number;
  pulledProducts: number;
  pulledReceipts: number;
  pendingRemaining: number;
  lastSyncedAt: string | null;
  error?: string;
}

/**
 * Enqueues an offline mutation into SQLite AND applies it optimistically
 * to the local SQLite tables so the user sees instant feedback even with zero signal.
 */
export async function enqueueOfflineClientCreate(input: {
  name: string;
  contactName?: string;
  email?: string;
  phone?: string;
  country?: string;
  currency?: string;
  notes?: string;
}): Promise<string> {
  const db = await getLocalDb();
  const mutationId = `mut_cli_${generateUuid()}`;
  const tempId = `local_${generateUuid()}`;
  const now = new Date().toISOString();

  await db.runAsync(
    `INSERT INTO clients (id, name, contact_name, email, phone, country, currency, tier, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'Standard', ?, ?)`,
    [
      tempId,
      input.name.trim(),
      input.contactName?.trim() || null,
      input.email?.trim() || null,
      input.phone?.trim() || null,
      input.country?.trim() || "US",
      (input.currency || "USD").toUpperCase(),
      input.notes?.trim() || null,
      now,
    ]
  );

  await db.runAsync(
    `INSERT INTO pending_mutations (client_mutation_id, entity, operation, payload_json, created_at)
     VALUES (?, 'clients', 'create', ?, ?)`,
    [mutationId, JSON.stringify({ ...input, localTempId: tempId }), now]
  );

  return mutationId;
}

/**
 * Records a Walk-in POS Sale 100% offline:
 * 1. Saves local receipt immediately
 * 2. Atomically decrements local SQLite product stock
 * 3. Queues an idempotent `pos_sale.create` mutation to sync when online
 */
export async function enqueueOfflinePosSale(input: {
  clientName: string;
  clientId?: string | null;
  saleChannel?: SaleChannel;
  notes?: string | null;
  cashTendered?: number | null;
  changeGiven?: number | null;
  currency: string;
  rail: string;
  items: Array<{ productId?: string; description: string; quantity: number; unitPrice: number }>;
}): Promise<{ mutationId: string; receiptNumber: string; totalAmount: number; saleChannel: SaleChannel }> {
  const db = await getLocalDb();
  const mutationId = `mut_pos_${generateUuid()}`;
  const localReceiptId = `local_rcp_${generateUuid()}`;
  const receiptNumber = `RCP-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const totalAmount = input.items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  const now = new Date().toISOString();
  const cleanCurrency = input.currency.toUpperCase();
  const saleChannel: SaleChannel =
    input.saleChannel || (input.clientId ? "crm" : "pos");
  const hasCashTendered =
    typeof input.cashTendered === "number" &&
    Number.isFinite(input.cashTendered) &&
    input.cashTendered > 0;
  const cleanChange =
    typeof input.changeGiven === "number" &&
    Number.isFinite(input.changeGiven) &&
    input.changeGiven > 0
      ? Number(input.changeGiven.toFixed(2))
      : 0;
  const cashNoteSuffix = hasCashTendered
    ? ` · Cash Paid: ${cleanCurrency} ${input.cashTendered!.toLocaleString()}${
        cleanChange > 0 ? ` · Change: ${cleanCurrency} ${cleanChange.toLocaleString()}` : ""
      }`
    : "";
  const baseNotes =
    input.notes ||
    (saleChannel === "crm"
      ? "Mobile POS Sale (CRM Customer)"
      : "Counter / Walk-in Sale (Mobile POS)");
  const saleNotes = `${baseNotes}${cashNoteSuffix}`;

  await db.runAsync(
    `INSERT INTO receipts (id, receipt_number, client_name, client_id, amount, currency, rail, status, sale_channel, notes, items_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'PAID', ?, ?, ?, ?)`,
    [
      localReceiptId,
      receiptNumber,
      input.clientName || "Walk-in Customer",
      input.clientId || null,
      totalAmount,
      cleanCurrency,
      input.rail || "Cash / POS",
      saleChannel,
      saleNotes,
      JSON.stringify(input.items),
      now,
    ]
  );

  for (const item of input.items) {
    if (!item.productId) continue;
    const qty = Math.abs(Math.round(Number(item.quantity || 0)));
    if (qty <= 0) continue;
    await db.runAsync(
      `UPDATE products
       SET stock_quantity = MAX(0, COALESCE(stock_quantity, 0) - ?), updated_at = ?
       WHERE id = ? AND COALESCE(track_inventory, 1) = 1`,
      [qty, now, item.productId]
    );
  }

  await db.runAsync(
    `INSERT INTO pending_mutations (client_mutation_id, entity, operation, payload_json, created_at)
     VALUES (?, 'pos_sale', 'create', ?, ?)`,
    [
      mutationId,
      JSON.stringify({
        receiptNumber,
        clientName: input.clientName || "Walk-in Customer",
        clientId: input.clientId || null,
        saleChannel,
        notes: saleNotes,
        amount: totalAmount,
        currency: cleanCurrency,
        rail: input.rail || "Cash / POS",
        items: input.items,
        localTempId: localReceiptId,
      }),
      now,
    ]
  );

  return { mutationId, receiptNumber, totalAmount, saleChannel };
}

export async function enqueueOfflineProductCreate(input: {
  name: string;
  sku?: string;
  unitPrice: number;
  costPrice?: number;
  currency: string;
  stockQuantity: number;
  category?: string;
}): Promise<string> {
  const db = await getLocalDb();
  const mutationId = `mut_prd_${generateUuid()}`;
  const prodId = `PRD-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const now = new Date().toISOString();
  const cleanCost = Math.max(0, Number(input.costPrice || 0));

  await db.runAsync(
    `INSERT INTO products (
       id, sku, name, category, unit_price, cost_price, currency,
       track_inventory, stock_quantity, low_stock_threshold, unit_label, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 5, 'unit', ?)`,
    [
      prodId,
      input.sku?.trim() || null,
      input.name.trim(),
      input.category?.trim() || "General",
      Number(input.unitPrice || 0),
      cleanCost,
      input.currency.toUpperCase(),
      Math.max(0, Math.round(Number(input.stockQuantity || 0))),
      now,
    ]
  );

  await db.runAsync(
    `INSERT INTO pending_mutations (client_mutation_id, entity, operation, payload_json, created_at)
     VALUES (?, 'products', 'create', ?, ?)`,
    [
      mutationId,
      JSON.stringify({
        id: prodId,
        name: input.name.trim(),
        sku: input.sku?.trim() || undefined,
        category: input.category?.trim() || "General",
        unitPrice: Number(input.unitPrice || 0),
        costPrice: cleanCost,
        currency: input.currency.toUpperCase(),
        trackInventory: true,
        stockQuantity: Math.max(0, Math.round(Number(input.stockQuantity || 0))),
      }),
      now,
    ]
  );

  return prodId;
}

export async function enqueueOfflineProductRestock(
  productId: string,
  addQty: number
): Promise<number | null> {
  const delta = Math.round(Number(addQty || 0));
  if (!productId || !Number.isFinite(delta) || delta === 0) return null;

  const db = await getLocalDb();
  const now = new Date().toISOString();
  const mutationId = `mut_stk_${generateUuid()}`;

  await db.runAsync(
    `UPDATE products
     SET stock_quantity = MAX(0, COALESCE(stock_quantity, 0) + ?),
         track_inventory = CASE WHEN ? > 0 THEN 1 ELSE COALESCE(track_inventory, 1) END,
         updated_at = ?
     WHERE id = ?`,
    [delta, delta, now, productId]
  );

  await db.runAsync(
    `INSERT INTO pending_mutations (client_mutation_id, entity, operation, payload_json, created_at)
     VALUES (?, 'products', 'stock_delta', ?, ?)`,
    [mutationId, JSON.stringify({ id: productId, delta }), now]
  );

  const row = await db.getFirstAsync<{ stock_quantity: number }>(
    `SELECT stock_quantity FROM products WHERE id = ? LIMIT 1`,
    [productId]
  );
  return row ? Number(row.stock_quantity || 0) : null;
}

export async function enqueueOfflineProductUpdate(input: {
  id: string;
  name: string;
  sku?: string | null;
  unitPrice: number;
  costPrice?: number;
  stockQuantity: number;
  previousStockQuantity: number;
}): Promise<void> {
  const db = await getLocalDb();
  const now = new Date().toISOString();
  const cleanStock = Math.max(0, Math.round(Number(input.stockQuantity || 0)));
  const cleanPrev = Math.max(0, Math.round(Number(input.previousStockQuantity || 0)));
  const cleanCost = Math.max(0, Number(input.costPrice || 0));
  const delta = cleanStock - cleanPrev;

  await db.runAsync(
    `UPDATE products
     SET name = ?, sku = ?, unit_price = ?, cost_price = ?, stock_quantity = ?, track_inventory = 1, updated_at = ?
     WHERE id = ?`,
    [
      input.name.trim(),
      input.sku?.trim() || null,
      Number(input.unitPrice || 0),
      cleanCost,
      cleanStock,
      now,
      input.id,
    ]
  );

  await db.runAsync(
    `INSERT INTO pending_mutations (client_mutation_id, entity, operation, payload_json, created_at)
     VALUES (?, 'products', 'update', ?, ?)`,
    [
      `mut_prdupd_${generateUuid()}`,
      JSON.stringify({
        id: input.id,
        name: input.name.trim(),
        sku: input.sku?.trim() || null,
        unitPrice: Number(input.unitPrice || 0),
        costPrice: cleanCost,
        trackInventory: true,
        ...(delta === 0 ? { stockQuantity: cleanStock } : {}),
      }),
      now,
    ]
  );

  if (delta !== 0) {
    await db.runAsync(
      `INSERT INTO pending_mutations (client_mutation_id, entity, operation, payload_json, created_at)
       VALUES (?, 'products', 'stock_delta', ?, ?)`,
      [
        `mut_stk_${generateUuid()}`,
        JSON.stringify({ id: input.id, delta }),
        new Date(Date.now() + 1).toISOString(),
      ]
    );
  }
}

export async function enqueueOfflineExpenseCreate(input: {
  vendor: string;
  category?: string;
  amount: number;
  currency: string;
  notes?: string;
}): Promise<string> {
  const db = await getLocalDb();
  const mutationId = `mut_exp_${generateUuid()}`;
  const tempId = `local_exp_${generateUuid()}`;
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  const normalizedCategory = slugifyCategory(input.category || "operations");

  await db.runAsync(
    `INSERT INTO expenses (id, vendor, category, amount, currency, date, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      tempId,
      input.vendor.trim(),
      normalizedCategory,
      Number(input.amount || 0),
      input.currency.toUpperCase(),
      today,
      input.notes?.trim() || null,
      now,
    ]
  );

  await db.runAsync(
    `INSERT INTO pending_mutations (client_mutation_id, entity, operation, payload_json, created_at)
     VALUES (?, 'expenses', 'create', ?, ?)`,
    [
      mutationId,
      JSON.stringify({
        vendor: input.vendor.trim(),
        category: normalizedCategory,
        amount: Number(input.amount || 0),
        currency: input.currency.toUpperCase(),
        date: today,
        notes: input.notes?.trim() || undefined,
        localTempId: tempId,
      }),
      now,
    ]
  );

  return mutationId;
}

export async function enqueueOfflineInvoiceCreate(input: {
  clientName: string;
  clientEmail?: string;
  amount: number;
  currency: string;
  notes?: string;
}): Promise<string> {
  const db = await getLocalDb();
  const mutationId = `mut_inv_${generateUuid()}`;
  const tempId = `local_inv_${generateUuid()}`;
  const invoiceNumber = `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const now = new Date().toISOString();
  const dueDate = new Date(Date.now() + 14 * 86400000).toISOString();

  await db.runAsync(
    `INSERT INTO invoices (id, invoice_number, client_name, client_email, amount, amount_paid, currency, status, due_date, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, 'PENDING', ?, ?, ?)`,
    [
      tempId,
      invoiceNumber,
      input.clientName.trim(),
      input.clientEmail?.trim() || null,
      Number(input.amount || 0),
      input.currency.toUpperCase(),
      dueDate,
      input.notes?.trim() || null,
      now,
    ]
  );

  await db.runAsync(
    `INSERT INTO pending_mutations (client_mutation_id, entity, operation, payload_json, created_at)
     VALUES (?, 'invoices', 'create', ?, ?)`,
    [
      mutationId,
      JSON.stringify({
        invoiceNumber,
        clientName: input.clientName.trim(),
        clientEmail: input.clientEmail?.trim() || undefined,
        amount: Number(input.amount || 0),
        currency: input.currency.toUpperCase(),
        dueDate,
        notes: input.notes?.trim() || undefined,
        items: [{ description: input.notes?.trim() || "Professional Services", quantity: 1, rate: Number(input.amount || 0), amount: Number(input.amount || 0) }],
        localTempId: tempId,
      }),
      now,
    ]
  );

  return invoiceNumber;
}

export async function enqueueOfflineQuoteCreate(input: {
  clientName: string;
  clientEmail?: string;
  amount: number;
  currency: string;
  notes?: string;
}): Promise<string> {
  const db = await getLocalDb();
  const mutationId = `mut_qt_${generateUuid()}`;
  const tempId = `local_qt_${generateUuid()}`;
  const quoteNumber = `QT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const now = new Date().toISOString();
  const validUntil = new Date(Date.now() + 30 * 86400000).toISOString();

  await db.runAsync(
    `INSERT INTO quotes (id, quote_number, client_name, client_email, amount, currency, status, valid_until, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?)`,
    [
      tempId,
      quoteNumber,
      input.clientName.trim(),
      input.clientEmail?.trim() || null,
      Number(input.amount || 0),
      input.currency.toUpperCase(),
      validUntil,
      input.notes?.trim() || null,
      now,
    ]
  );

  await db.runAsync(
    `INSERT INTO pending_mutations (client_mutation_id, entity, operation, payload_json, created_at)
     VALUES (?, 'quotes', 'create', ?, ?)`,
    [
      mutationId,
      JSON.stringify({
        quoteNumber,
        clientName: input.clientName.trim(),
        clientEmail: input.clientEmail?.trim() || undefined,
        amount: Number(input.amount || 0),
        currency: input.currency.toUpperCase(),
        validUntil,
        notes: input.notes?.trim() || undefined,
        items: [{ description: input.notes?.trim() || "Proposed Scope", quantity: 1, rate: Number(input.amount || 0), amount: Number(input.amount || 0) }],
        localTempId: tempId,
      }),
      now,
    ]
  );

  return quoteNumber;
}

/**
 * Full bi-directional sync:
 * 1. Push any queued offline mutations to POST /api/sync/push (idempotent!)
 * 2. Pull incremental/full updates from GET /api/sync/pull into SQLite
 */
export async function syncWithServer(): Promise<SyncRunSummary> {
  const db = await getLocalDb();
  let pushed = 0;

  // STEP 1: Push pending offline mutations first
  const pending = await db.getAllAsync<PendingMutationRow>(
    `SELECT * FROM pending_mutations ORDER BY created_at ASC LIMIT 50`
  );

  if (pending.length > 0) {
    const pushRes = await apiFetch<{
      serverTime: string;
      results: Array<{
        clientMutationId: string;
        status: "applied" | "duplicate_skipped" | "error";
        serverId?: string | null;
        error?: string;
      }>;
    }>("/api/sync/push", {
      method: "POST",
      body: JSON.stringify({
        mutations: pending.map((m) => ({
          clientMutationId: m.client_mutation_id,
          entity: m.entity,
          operation: m.operation,
          payload: JSON.parse(m.payload_json),
        })),
      }),
    });

    if (!pushRes.ok) {
      const rem = await db.getFirstAsync<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM pending_mutations`);
      return {
        pushed: 0,
        pulledClients: 0,
        pulledProducts: 0,
        pulledReceipts: 0,
        pendingRemaining: rem?.cnt ?? pending.length,
        lastSyncedAt: await getSyncMeta("last_synced_at"),
        error: pushRes.error || "Could not push offline changes",
      };
    }

    for (const r of pushRes.data.results || []) {
      const orig = pending.find((p) => p.client_mutation_id === r.clientMutationId);
      if (r.status === "applied" || r.status === "duplicate_skipped") {
        pushed += 1;
        // Remove optimistic local_* temp placeholder so the canonical server UUID replaces it on pull
        if (orig) {
          try {
            const p = JSON.parse(orig.payload_json);
            if (p.localTempId && orig.entity === "clients") {
              await db.runAsync(`DELETE FROM clients WHERE id = ?`, [p.localTempId]);
            }
            if (p.localTempId && orig.entity === "pos_sale") {
              await db.runAsync(`DELETE FROM receipts WHERE id = ?`, [p.localTempId]);
            }
            if (p.localTempId && orig.entity === "expenses") {
              await db.runAsync(`DELETE FROM expenses WHERE id = ?`, [p.localTempId]);
            }
            if (p.localTempId && orig.entity === "invoices") {
              await db.runAsync(`DELETE FROM invoices WHERE id = ?`, [p.localTempId]);
            }
            if (p.localTempId && orig.entity === "quotes") {
              await db.runAsync(`DELETE FROM quotes WHERE id = ?`, [p.localTempId]);
            }
          } catch {
            // Non-fatal
          }
        }
        await db.runAsync(
          `DELETE FROM pending_mutations WHERE client_mutation_id = ?`,
          [r.clientMutationId]
        );
      } else {
        await db.runAsync(
          `UPDATE pending_mutations SET last_error = ? WHERE client_mutation_id = ?`,
          [r.error || "Sync error", r.clientMutationId]
        );
      }
    }
  }

  // STEP 2: Pull updates from CloudHike Postgres
  const lastSynced = await getSyncMeta("last_synced_at");
  const pullPath = lastSynced
    ? `/api/sync/pull?since=${encodeURIComponent(lastSynced)}`
    : "/api/sync/pull";

  const pullRes = await apiFetch<{
    serverTime: string;
    data: {
      clients?: any[];
      products?: any[];
      receipts?: any[];
      invoices?: any[];
      quotes?: any[];
      expenses?: any[];
    };
  }>(pullPath);

  if (!pullRes.ok) {
    const rem = await db.getFirstAsync<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM pending_mutations`);
    return {
      pushed,
      pulledClients: 0,
      pulledProducts: 0,
      pulledReceipts: 0,
      pendingRemaining: rem?.cnt ?? 0,
      lastSyncedAt: lastSynced,
      error: pullRes.error || "Could not pull updates from server",
    };
  }

  const clients = pullRes.data.data?.clients || [];
  const products = pullRes.data.data?.products || [];
  const receipts = pullRes.data.data?.receipts || [];
  const invoices = pullRes.data.data?.invoices || [];
  const quotes = pullRes.data.data?.quotes || [];
  const expenses = pullRes.data.data?.expenses || [];

  for (const c of clients) {
    await db.runAsync(
      `INSERT INTO clients (id, name, contact_name, email, phone, country, currency, tier, notes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         contact_name = excluded.contact_name,
         email = excluded.email,
         phone = excluded.phone,
         country = excluded.country,
         currency = excluded.currency,
         tier = excluded.tier,
         notes = excluded.notes,
         updated_at = excluded.updated_at`,
      [
        String(c.id),
        String(c.name || ""),
        c.contact_name ?? null,
        c.email ?? null,
        c.phone ?? null,
        c.country ?? null,
        c.currency ?? "USD",
        c.tier ?? "Standard",
        c.notes ?? null,
        c.updated_at || c.created_at || null,
      ]
    );
  }

  // Protect any still-pending local stock deductions, restocks, or edits from being overwritten on pull
  const remainingPending = await db.getAllAsync<PendingMutationRow>(
    `SELECT * FROM pending_mutations ORDER BY created_at ASC LIMIT 200`
  );
  const pendingStockDeltaByProduct = new Map<string, number>();
  const pendingEditedProductIds = new Set<string>();

  for (const m of remainingPending) {
    try {
      const payload = JSON.parse(m.payload_json);
      if (m.entity === "pos_sale" && m.operation === "create" && Array.isArray(payload.items)) {
        for (const it of payload.items) {
          const pid = String(it?.productId || it?.product_id || "").trim();
          const qty = Math.abs(Math.round(Number(it?.quantity ?? it?.qty ?? 0)));
          if (pid && qty > 0) {
            pendingStockDeltaByProduct.set(pid, (pendingStockDeltaByProduct.get(pid) || 0) - qty);
          }
        }
      } else if (m.entity === "products" && m.operation === "stock_delta") {
        const pid = String(payload?.id || "").trim();
        const delta = Math.round(Number(payload?.delta ?? 0));
        if (pid && Number.isFinite(delta) && delta !== 0) {
          pendingStockDeltaByProduct.set(pid, (pendingStockDeltaByProduct.get(pid) || 0) + delta);
        }
      } else if (
        m.entity === "products" &&
        (m.operation === "create" || m.operation === "update")
      ) {
        const pid = String(payload?.id || "").trim();
        if (pid) pendingEditedProductIds.add(pid);
      }
    } catch {
      // ignore malformed pending mutation JSON
    }
  }

  for (const p of products) {
    const pid = String(p.id);
    if (pendingEditedProductIds.has(pid)) {
      continue;
    }
    const serverStock = Number(p.stock_quantity ?? p.stockQuantity ?? 0);
    const pendingDelta = pendingStockDeltaByProduct.get(pid) || 0;
    const effectiveStock = Math.max(0, serverStock + pendingDelta);
    const trackInv =
      p.track_inventory === false || p.track_inventory === 0 || p.trackInventory === false ? 0 : 1;

    await db.runAsync(
      `INSERT INTO products (
         id, sku, name, description, category, unit_price, cost_price, currency,
         track_inventory, stock_quantity, low_stock_threshold, unit_label, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         sku = excluded.sku,
         name = excluded.name,
         description = excluded.description,
         category = excluded.category,
         unit_price = excluded.unit_price,
         cost_price = excluded.cost_price,
         currency = excluded.currency,
         track_inventory = excluded.track_inventory,
         stock_quantity = excluded.stock_quantity,
         low_stock_threshold = excluded.low_stock_threshold,
         unit_label = excluded.unit_label,
         updated_at = excluded.updated_at`,
      [
        pid,
        p.sku ?? null,
        String(p.name || ""),
        p.description ?? null,
        p.category ?? "General",
        Number(p.unit_price ?? 0),
        Number(p.cost_price ?? 0),
        String(p.currency || "USD"),
        trackInv,
        effectiveStock,
        Number(p.low_stock_threshold ?? 5),
        String(p.unit_label || "unit"),
        p.updated_at || p.created_at || null,
      ]
    );
  }

  for (const r of receipts) {
    const channel = classifyReceiptChannel({
      sale_channel: r.sale_channel ?? null,
      invoice_id: r.invoice_id ?? null,
      client_id: r.client_id ?? null,
      client_name: r.client_name ?? null,
      rail: r.rail ?? null,
      notes: r.notes ?? null,
    });
    await db.runAsync(
      `INSERT INTO receipts (id, receipt_number, client_name, client_id, invoice_id, amount, currency, rail, status, sale_channel, notes, items_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         receipt_number = excluded.receipt_number,
         client_name = excluded.client_name,
         client_id = excluded.client_id,
         invoice_id = excluded.invoice_id,
         amount = excluded.amount,
         currency = excluded.currency,
         rail = excluded.rail,
         status = excluded.status,
         sale_channel = excluded.sale_channel,
         notes = excluded.notes,
         items_json = excluded.items_json`,
      [
        String(r.id),
        String(r.receipt_number || ""),
        String(r.client_name || "Customer"),
        r.client_id ? String(r.client_id) : null,
        r.invoice_id ? String(r.invoice_id) : null,
        Number(r.amount ?? 0),
        String(r.currency || "USD"),
        r.rail ?? null,
        r.status ?? "PAID",
        channel,
        r.notes ?? null,
        typeof r.items === "string" ? r.items : JSON.stringify(r.items || []),
        r.created_at || new Date().toISOString(),
      ]
    );
  }

  for (const inv of invoices) {
    await db.runAsync(
      `INSERT INTO invoices (id, invoice_number, client_name, client_email, amount, amount_paid, currency, status, due_date, notes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         invoice_number = excluded.invoice_number,
         client_name = excluded.client_name,
         client_email = excluded.client_email,
         amount = excluded.amount,
         amount_paid = excluded.amount_paid,
         currency = excluded.currency,
         status = excluded.status,
         due_date = excluded.due_date,
         notes = excluded.notes,
         updated_at = excluded.updated_at`,
      [
        String(inv.id),
        String(inv.invoice_number || ""),
        String(inv.client_name || "Client"),
        inv.client_email ?? null,
        Number(inv.amount ?? 0),
        Number(inv.amount_paid ?? 0),
        String(inv.currency || "USD"),
        String(inv.status || "PENDING"),
        inv.due_date ?? null,
        inv.notes ?? null,
        inv.updated_at || inv.created_at || null,
      ]
    );
  }

  for (const q of quotes) {
    await db.runAsync(
      `INSERT INTO quotes (id, quote_number, client_name, client_email, amount, currency, status, valid_until, notes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         quote_number = excluded.quote_number,
         client_name = excluded.client_name,
         client_email = excluded.client_email,
         amount = excluded.amount,
         currency = excluded.currency,
         status = excluded.status,
         valid_until = excluded.valid_until,
         notes = excluded.notes,
         updated_at = excluded.updated_at`,
      [
        String(q.id),
        String(q.quote_number || ""),
        String(q.client_name || "Client"),
        q.client_email ?? null,
        Number(q.amount ?? 0),
        String(q.currency || "USD"),
        String(q.status || "DRAFT"),
        q.valid_until ?? null,
        q.notes ?? null,
        q.updated_at || q.created_at || null,
      ]
    );
  }

  for (const exp of expenses) {
    await db.runAsync(
      `INSERT INTO expenses (id, vendor, category, amount, currency, date, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         vendor = excluded.vendor,
         category = excluded.category,
         amount = excluded.amount,
         currency = excluded.currency,
         date = excluded.date,
         notes = excluded.notes`,
      [
        String(exp.id),
        String(exp.vendor || "Vendor"),
        slugifyCategory(exp.category || "operations"),
        Number(exp.amount ?? 0),
        String(exp.currency || "USD"),
        exp.date ?? null,
        exp.notes ?? null,
        exp.created_at || new Date().toISOString(),
      ]
    );
  }

  const nextSyncedAt = pullRes.data.serverTime || new Date().toISOString();
  await setSyncMeta("last_synced_at", nextSyncedAt);

  const rem = await db.getFirstAsync<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM pending_mutations`);
  return {
    pushed,
    pulledClients: clients.length,
    pulledProducts: products.length,
    pulledReceipts: receipts.length,
    pendingRemaining: rem?.cnt ?? 0,
    lastSyncedAt: nextSyncedAt,
  };
}
