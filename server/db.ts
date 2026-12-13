import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const SQLITE_DB_PATH = path.join(DATA_DIR, 'facturave.db');

let dbInstance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new Database(SQLITE_DB_PATH);

  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      rif_prefix TEXT NOT NULL,
      rif_number TEXT NOT NULL,
      rif_formatted TEXT NOT NULL UNIQUE COLLATE NOCASE,
      taxpayer_type TEXT NOT NULL,
      iva_condition TEXT NOT NULL,
      retention_rate INTEGER NOT NULL DEFAULT 0,
      business_name TEXT NOT NULL,
      trade_name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL,
      municipality TEXT NOT NULL,
      city TEXT NOT NULL,
      parish TEXT NOT NULL DEFAULT '',
      fiscal_address TEXT NOT NULL,
      postal_code TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS catalog_items (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'Unidad',
      price_usd REAL NOT NULL DEFAULT 0,
      tax_rate TEXT NOT NULL DEFAULT '16',
      track_inventory INTEGER NOT NULL DEFAULT 0,
      stock REAL NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT NOT NULL,
      control_number TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL,
      client_id TEXT NOT NULL,
      client_rif TEXT NOT NULL,
      client_business_name TEXT NOT NULL,
      client_trade_name TEXT NOT NULL DEFAULT '',
      client_iva_condition TEXT NOT NULL,
      client_retention_rate INTEGER NOT NULL DEFAULT 0,
      client_fiscal_address TEXT NOT NULL DEFAULT '',
      client_city TEXT NOT NULL DEFAULT '',
      client_municipality TEXT NOT NULL DEFAULT '',
      client_state TEXT NOT NULL DEFAULT '',
      client_postal_code TEXT NOT NULL DEFAULT '',
      client_phone TEXT NOT NULL DEFAULT '',
      client_email TEXT NOT NULL DEFAULT '',
      payment_condition TEXT NOT NULL,
      currency_mode TEXT NOT NULL,
      bcv_rate REAL NOT NULL,
      apply_igtf INTEGER NOT NULL DEFAULT 0,
      igtf_amount_paid_usd REAL NOT NULL DEFAULT 0,
      apply_retention INTEGER NOT NULL DEFAULT 0,
      ship_reference TEXT NOT NULL DEFAULT '',
      ship_vessel TEXT NOT NULL DEFAULT '',
      ship_line TEXT NOT NULL DEFAULT '',
      ship_voyage_date TEXT NOT NULL DEFAULT '',
      ship_origin TEXT NOT NULL DEFAULT '',
      ship_shipper TEXT NOT NULL DEFAULT '',
      ship_destination TEXT NOT NULL DEFAULT '',
      ship_consignee TEXT NOT NULL DEFAULT '',
      ship_packages TEXT NOT NULL DEFAULT '',
      ship_contents TEXT NOT NULL DEFAULT '',
      exempt_usd REAL NOT NULL DEFAULT 0,
      taxable16_usd REAL NOT NULL DEFAULT 0,
      taxable8_usd REAL NOT NULL DEFAULT 0,
      iva16_usd REAL NOT NULL DEFAULT 0,
      iva8_usd REAL NOT NULL DEFAULT 0,
      total_iva_usd REAL NOT NULL DEFAULT 0,
      subtotal_usd REAL NOT NULL DEFAULT 0,
      retention_iva_usd REAL NOT NULL DEFAULT 0,
      igtf_base_usd REAL NOT NULL DEFAULT 0,
      igtf_usd REAL NOT NULL DEFAULT 0,
      total_usd REAL NOT NULL DEFAULT 0,
      exempt_ves REAL NOT NULL DEFAULT 0,
      taxable16_ves REAL NOT NULL DEFAULT 0,
      taxable8_ves REAL NOT NULL DEFAULT 0,
      iva16_ves REAL NOT NULL DEFAULT 0,
      iva8_ves REAL NOT NULL DEFAULT 0,
      total_iva_ves REAL NOT NULL DEFAULT 0,
      subtotal_ves REAL NOT NULL DEFAULT 0,
      retention_iva_ves REAL NOT NULL DEFAULT 0,
      igtf_base_ves REAL NOT NULL DEFAULT 0,
      igtf_ves REAL NOT NULL DEFAULT 0,
      total_ves REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      catalog_item_id TEXT NOT NULL DEFAULT '',
      code TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'Unidad',
      quantity REAL NOT NULL DEFAULT 1,
      unit_price_usd REAL NOT NULL DEFAULT 0,
      discount_percent REAL NOT NULL DEFAULT 0,
      tax_rate TEXT NOT NULL DEFAULT '16'
    );

    CREATE INDEX IF NOT EXISTS idx_invoices_client_id ON invoices(client_id);
    CREATE INDEX IF NOT EXISTS idx_invoices_issue_date ON invoices(issue_date DESC);
    CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON invoice_items(invoice_id);
  `);

  dbInstance = db;
  return db;
}
