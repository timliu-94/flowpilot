// SQLite schema. Dialect-portable (SQLite on device via Capacitor, sql.js on
// web, node:sqlite in tests). Design seams for the future cloud migration:
//   - TEXT UUID primary keys (client-generated) everywhere
//   - owner_id on every business table (fixed 'local' until auth lands)
//   - updated_at + deleted_at (soft delete; queries filter deleted_at IS NULL)
//   - outbox change-log, written on every mutation, consumed by nobody yet
// Amounts are integer minor units (fen) end-to-end.
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS app_migrations (
  id TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS counterparties (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'local',
  name TEXT NOT NULL,
  short TEXT, role TEXT, type TEXT, contact TEXT, phone TEXT, email TEXT,
  country TEXT, region TEXT, address TEXT,
  note TEXT NOT NULL DEFAULT '',
  status TEXT DEFAULT 'Active',
  receivable INTEGER DEFAULT 0,
  payable INTEGER DEFAULT 0,
  last TEXT DEFAULT 'None',
  color TEXT DEFAULT 'blue',
  initial TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS fund_accounts (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'local',
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  currency TEXT NOT NULL,
  opening INTEGER NOT NULL DEFAULT 0,   -- minor units (fen)
  status TEXT DEFAULT 'Active',
  color TEXT, initial TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS bills (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'local',
  bill_no TEXT NOT NULL,
  direction TEXT NOT NULL,
  counterparty TEXT,
  subject TEXT,
  target_minor INTEGER NOT NULL,
  currency TEXT DEFAULT 'CNY',
  due_date TEXT,
  category TEXT,
  tags_json TEXT DEFAULT '[]',
  payment_method TEXT,
  remark TEXT,
  attachments_json TEXT DEFAULT '[]',
  reminders_json TEXT DEFAULT '[]',
  status TEXT,
  created_at TEXT,
  updated_at TEXT,
  deleted_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bills_billno_owner ON bills(owner_id, bill_no) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT 'local',
  bill_id TEXT,
  account_id TEXT,              -- FK seam to fund_accounts; resolved from label when possible
  account TEXT,                 -- free-text label kept for display compatibility
  occurred_at TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  direction TEXT,               -- INCOME | EXPENSE
  transaction_type TEXT,        -- BILL_RECEIPT | BILL_PAYMENT | DIRECT_INCOME | DIRECT_EXPENSE
  status TEXT DEFAULT 'ACTIVE', -- ACTIVE | VOIDED
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now')),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_tx_bill ON transactions(bill_id);
CREATE INDEX IF NOT EXISTS idx_tx_account ON transactions(account_id);
CREATE INDEX IF NOT EXISTS idx_tx_occurred ON transactions(occurred_at);

CREATE TABLE IF NOT EXISTS outbox (
  id TEXT PRIMARY KEY,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  op TEXT NOT NULL,             -- create | update | delete
  payload_json TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  synced_at TEXT
);
`;
