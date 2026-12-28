import * as SQLite from "expo-sqlite";

export interface LocalClient {
  id: string;
  name: string;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  country: string | null;
  currency: string | null;
  tier: string | null;
  notes: string | null;
  updated_at: string | null;
}

export interface LocalProduct {
  id: string;
  sku: string | null;
  name: string;
  description: string | null;
  category: string | null;
  unit_price: number;
  cost_price: number;
  currency: string;
  track_inventory: number;
  stock_quantity: number;
  low_stock_threshold: number;
  unit_label: string;
  updated_at: string | null;
}

export interface LocalReceipt {
  id: string;
  receipt_number: string;
  client_name: string;
  client_id?: string | null;
  invoice_id?: string | null;
  amount: number;
  currency: string;
  rail: string | null;
  status: string | null;
  sale_channel?: "crm" | "pos" | null;
  notes?: string | null;
  items_json: string | null;
  created_at: string;
}

export interface LocalInvoice {
  id: string;
  invoice_number: string;
  client_name: string;
  client_email: string | null;
  amount: number;
  amount_paid: number;
  currency: string;
  status: string;
  due_date: string | null;
  notes: string | null;
  updated_at: string | null;
}

export interface LocalQuote {
  id: string;
  quote_number: string;
  client_name: string;
  client_email: string | null;
  amount: number;
  currency: string;
  status: string;
  valid_until: string | null;
  notes: string | null;
  updated_at: string | null;
}

export interface LocalExpense {
  id: string;
  vendor: string;
  category: string | null;
  amount: number;
  currency: string;
  date: string | null;
  notes: string | null;
  created_at: string | null;
}

export interface PendingMutationRow {
  client_mutation_id: string;
  entity: string;
  operation: string;
  payload_json: string;
  created_at: string;
  last_error: string | null;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getLocalDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync("doneasap_offline.db");
      await db.execAsync(`
        PRAGMA journal_mode = WAL;

        CREATE TABLE IF NOT EXISTS sync_meta (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT
        );

        CREATE TABLE IF NOT EXISTS clients (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          contact_name TEXT,
          email TEXT,
          phone TEXT,
          country TEXT,
          currency TEXT,
          tier TEXT,
          notes TEXT,
          updated_at TEXT
        );

        CREATE TABLE IF NOT EXISTS products (
          id TEXT PRIMARY KEY NOT NULL,
          sku TEXT,
          name TEXT NOT NULL,
          description TEXT,
          category TEXT,
          unit_price REAL NOT NULL DEFAULT 0,
          cost_price REAL NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'USD',
          track_inventory INTEGER NOT NULL DEFAULT 1,
          stock_quantity INTEGER NOT NULL DEFAULT 0,
          low_stock_threshold INTEGER NOT NULL DEFAULT 5,
          unit_label TEXT NOT NULL DEFAULT 'unit',
          updated_at TEXT
        );

        CREATE TABLE IF NOT EXISTS receipts (
          id TEXT PRIMARY KEY NOT NULL,
          receipt_number TEXT NOT NULL,
          client_name TEXT NOT NULL,
          client_id TEXT,
          invoice_id TEXT,
          amount REAL NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'USD',
          rail TEXT,
          status TEXT,
          sale_channel TEXT,
          notes TEXT,
          items_json TEXT,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS expenses (
          id TEXT PRIMARY KEY NOT NULL,
          vendor TEXT NOT NULL,
          category TEXT,
          amount REAL NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'USD',
          date TEXT,
          notes TEXT,
          created_at TEXT
        );

        CREATE TABLE IF NOT EXISTS invoices (
          id TEXT PRIMARY KEY NOT NULL,
          invoice_number TEXT NOT NULL,
          client_name TEXT NOT NULL,
          client_email TEXT,
          amount REAL NOT NULL DEFAULT 0,
          amount_paid REAL NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'USD',
          status TEXT NOT NULL DEFAULT 'PENDING',
          due_date TEXT,
          notes TEXT,
          updated_at TEXT
        );

        CREATE TABLE IF NOT EXISTS quotes (
          id TEXT PRIMARY KEY NOT NULL,
          quote_number TEXT NOT NULL,
          client_name TEXT NOT NULL,
          client_email TEXT,
          amount REAL NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'USD',
          status TEXT NOT NULL DEFAULT 'DRAFT',
          valid_until TEXT,
          notes TEXT,
          updated_at TEXT
        );

        CREATE TABLE IF NOT EXISTS pending_mutations (
          client_mutation_id TEXT PRIMARY KEY NOT NULL,
          entity TEXT NOT NULL,
          operation TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          last_error TEXT
        );
      `);
      // Safe idempotent migrations for existing installs
      await db.execAsync(`ALTER TABLE receipts ADD COLUMN sale_channel TEXT;`).catch(() => {});
      await db.execAsync(`ALTER TABLE receipts ADD COLUMN client_id TEXT;`).catch(() => {});
      await db.execAsync(`ALTER TABLE receipts ADD COLUMN invoice_id TEXT;`).catch(() => {});
      await db.execAsync(`ALTER TABLE receipts ADD COLUMN notes TEXT;`).catch(() => {});
      return db;
    })();
  }
  return dbPromise;
}

export async function getSyncMeta(key: string): Promise<string | null> {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<{ value: string | null }>(
    `SELECT value FROM sync_meta WHERE key = ?`,
    [key]
  );
  return row?.value ?? null;
}

export async function setSyncMeta(key: string, value: string | null): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    `INSERT INTO sync_meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value]
  );
}

export async function clearLocalUserData(): Promise<void> {
  const db = await getLocalDb();
  await db.execAsync(`
    DELETE FROM clients;
    DELETE FROM products;
    DELETE FROM receipts;
    DELETE FROM invoices;
    DELETE FROM quotes;
    DELETE FROM expenses;
    DELETE FROM pending_mutations;
    DELETE FROM sync_meta;
  `);
}

export async function listLocalClients(): Promise<LocalClient[]> {
  const db = await getLocalDb();
  return db.getAllAsync<LocalClient>(`SELECT * FROM clients ORDER BY name ASC`);
}

export async function listLocalProducts(): Promise<LocalProduct[]> {
  const db = await getLocalDb();
  return db.getAllAsync<LocalProduct>(`SELECT * FROM products ORDER BY name ASC`);
}

export async function listLocalReceipts(limit = 500): Promise<LocalReceipt[]> {
  const db = await getLocalDb();
  return db.getAllAsync<LocalReceipt>(
    `SELECT * FROM receipts ORDER BY created_at DESC LIMIT ?`,
    [limit]
  );
}

export async function listLocalInvoices(limit = 500): Promise<LocalInvoice[]> {
  const db = await getLocalDb();
  return db.getAllAsync<LocalInvoice>(
    `SELECT * FROM invoices ORDER BY updated_at DESC LIMIT ?`,
    [limit]
  );
}

export async function listLocalQuotes(limit = 500): Promise<LocalQuote[]> {
  const db = await getLocalDb();
  return db.getAllAsync<LocalQuote>(
    `SELECT * FROM quotes ORDER BY updated_at DESC LIMIT ?`,
    [limit]
  );
}

export async function listLocalExpenses(limit = 500): Promise<LocalExpense[]> {
  const db = await getLocalDb();
  return db.getAllAsync<LocalExpense>(
    `SELECT * FROM expenses ORDER BY created_at DESC LIMIT ?`,
    [limit]
  );
}

export async function countPendingMutations(): Promise<number> {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM pending_mutations`
  );
  return row?.cnt ?? 0;
}

export async function deleteLocalRecord(
  table: "clients" | "products" | "invoices" | "quotes" | "expenses" | "receipts",
  id: string
): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`DELETE FROM ${table} WHERE id = ?`, [id]);
}
