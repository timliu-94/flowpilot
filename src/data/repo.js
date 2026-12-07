// Single data-access layer. Pages/UI talk only to this module; it owns all SQL.
// Backed by a pluggable adapter: Capacitor SQLite (native + web wasm) in the
// app, node:sqlite in tests. To migrate to the cloud later, add an HTTP adapter
// and point repo at it — no UI code changes.
import { localDateKey } from './local-date.js';
import { migrateEnglishData } from './english-migration.js';
import { SCHEMA_SQL } from './schema.js';
import { SEED_ACCOUNTS, SEED_COUNTERPARTIES, SEED_BILLS, resolveAccountId } from './seed.js';

const OWNER = 'local';
let db = null;
let ready = null;

function newId() {
  return (globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(16).slice(2)}`);
}
function nowISO() { return new Date().toISOString(); }

// --- adapter wiring -------------------------------------------------------
// The adapter serializes transactions with other operations on its connection.
export function configure(adapter) { db = adapter; }

export function init(adapter, { databaseName, seed = true } = {}) {
  if (!ready) {
    if (adapter) db = adapter;
    ready = bootstrap(databaseName, seed);
  }
  return ready;
}

// Normalize params so `undefined` becomes `null` — SQLite bindings (node:sqlite
// and the native Capacitor plugin) reject undefined.
function normalizeConnection(connection) {
  const clean = (params = []) => params.map((value) => value ?? null);
  return {
    query: (sql, params) => connection.query(sql, clean(params)),
    run: (sql, params) => connection.run(sql, clean(params)),
  };
}

function wrap(adapter) {
  return {
    ...normalizeConnection(adapter),
    exec: (sql) => adapter.exec(sql),
    transaction: (work) => adapter.transaction((connection) => work(normalizeConnection(connection))),
  };
}

async function bootstrap(databaseName, seed) {
  if (!db) {
    const { createCapacitorAdapter } = await import('./adapters/capacitor.js');
    db = await createCapacitorAdapter(databaseName);
  }
  db = wrap(db);
  await db.exec(SCHEMA_SQL);
  // Additive migration preserves databases created by earlier app versions.
  const columns = await db.query('PRAGMA table_info(transactions)');
  for (const column of ['currency', 'bank', 'payment_method', 'payer', 'payee', 'reference', 'remark']) {
    if (!columns.some(c => c.name === column)) await db.exec(`ALTER TABLE transactions ADD COLUMN ${column} TEXT`);
  }
  await db.transaction(async (tx) => {
    const contactColumns = await tx.query('PRAGMA table_info(counterparties)');
    if (!contactColumns.some(c => c.name === 'note')) {
      await tx.run("ALTER TABLE counterparties ADD COLUMN note TEXT NOT NULL DEFAULT ''");
    }
  });
  await migrateEnglishData(db);
  if (seed) await db.transaction(seedIfEmpty);
}

async function outbox(entity, entityId, op, payload, connection = db) {
  await connection.run(
    'INSERT INTO outbox (id, entity, entity_id, op, payload_json, created_at) VALUES (?,?,?,?,?,?)',
    [newId(), entity, entityId, op, payload == null ? null : JSON.stringify(payload), nowISO()]
  );
}

async function seedIfEmpty(connection) {
  const [{ n }] = await connection.query('SELECT COUNT(*) AS n FROM fund_accounts');
  if (Number(n) > 0) return;

  for (const a of SEED_ACCOUNTS) {
    await connection.run(
      'INSERT INTO fund_accounts (id, owner_id, name, type, currency, opening, status, color, initial) VALUES (?,?,?,?,?,?,?,?,?)',
      [a.id, OWNER, a.name, a.type, a.currency, a.opening, a.status, a.color, a.initial]
    );
  }
  for (const c of SEED_COUNTERPARTIES) {
    await connection.run(
      'INSERT INTO counterparties (id, owner_id, name, short, role, type, contact, phone, email, country, region, address, status, receivable, payable, last, color, initial) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [c.id, OWNER, c.name, c.short, c.role, c.type, c.contact, c.phone, c.email, c.country, c.region, c.address, c.status, c.receivable, c.payable, c.last, c.color, c.initial]
    );
  }
  for (const b of SEED_BILLS) {
    await insertBillRow(b, connection);
    for (const t of (b.transactions || [])) {
      const direction = b.direction === 'receivable' ? 'INCOME' : 'EXPENSE';
      const type = b.direction === 'receivable' ? 'BILL_RECEIPT' : 'BILL_PAYMENT';
      await connection.run(
        'INSERT INTO transactions (id, owner_id, bill_id, account_id, account, occurred_at, amount_minor, direction, transaction_type, status) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [t.id, OWNER, b.id, resolveAccountId(t.account, SEED_ACCOUNTS), t.account, t.occurredAt, t.amountMinor, direction, type, t.status || 'ACTIVE']
      );
    }
  }
}

// --- mappers --------------------------------------------------------------
function mapTx(t) {
  return { id: t.id, billId: t.bill_id, occurredAt: t.occurred_at, account: t.account, accountId: t.account_id, amountMinor: t.amount_minor, direction: t.direction, transactionType: t.transaction_type, status: t.status, currency: t.currency, bank: t.bank, paymentMethod: t.payment_method, payer: t.payer, payee: t.payee, reference: t.reference, remark: t.remark, billNo: t.bill_no, subject: t.subject };
}
function mapBill(row, txs) {
  return {
    id: row.id, billNo: row.bill_no, direction: row.direction, counterparty: row.counterparty,
    subject: row.subject, targetMinor: row.target_minor, currency: row.currency, dueDate: row.due_date,
    category: row.category, tags: JSON.parse(row.tags_json || '[]'), paymentMethod: row.payment_method,
    remark: row.remark, attachments: JSON.parse(row.attachments_json || '[]'), reminders: JSON.parse(row.reminders_json || '[]'),
    status: row.status, createdAt: row.created_at, updatedAt: row.updated_at,
    transactions: txs.filter((t) => t.bill_id === row.id).map(mapTx),
  };
}

async function insertBillRow(b, connection = db) {
  await connection.run(
    'INSERT INTO bills (id, owner_id, bill_no, direction, counterparty, subject, target_minor, currency, due_date, category, tags_json, payment_method, remark, attachments_json, reminders_json, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [b.id, OWNER, b.billNo, b.direction, b.counterparty, b.subject, b.targetMinor, b.currency || 'CNY', b.dueDate, b.category, JSON.stringify(b.tags || []), b.paymentMethod, b.remark || '', JSON.stringify(b.attachments || []), JSON.stringify(b.reminders || []), b.status, b.createdAt, b.updatedAt]
  );
}

// --- reads ----------------------------------------------------------------
export async function listBills() {
  const bills = await db.query('SELECT * FROM bills WHERE deleted_at IS NULL ORDER BY created_at DESC');
  const txs = await db.query('SELECT * FROM transactions WHERE deleted_at IS NULL');
  return bills.map((b) => mapBill(b, txs));
}

export async function listCounterparties() {
  return db.query('SELECT * FROM counterparties WHERE deleted_at IS NULL ORDER BY created_at DESC');
}

export async function listAccounts() {
  // Balance is DERIVED from opening + active flows (fen). Account balance is not
  // a stored fact. Only flows carrying a resolved account_id contribute.
  return db.query(`
    SELECT a.id, a.name, a.type, a.currency, a.opening, a.status, a.color, a.initial,
           a.opening + COALESCE((
             SELECT SUM(CASE WHEN t.direction = 'INCOME' THEN t.amount_minor ELSE -t.amount_minor END)
             FROM transactions t
             WHERE t.account_id = a.id AND t.status = 'ACTIVE' AND t.deleted_at IS NULL
           ), 0) AS balance
    FROM fund_accounts a
    WHERE a.deleted_at IS NULL
    ORDER BY a.created_at`);
}

// --- bills (writes) -------------------------------------------------------
export async function createBill(data) {
  const b = { ...data, id: data.id || newId(), createdAt: data.createdAt || nowISO(), updatedAt: nowISO() };
  await insertBillRow(b);
  await outbox('bill', b.id, 'create', b);
  return b;
}
export async function updateBill(id, data) {
  await db.run(
    'UPDATE bills SET counterparty=?, subject=?, target_minor=?, currency=?, due_date=?, category=?, tags_json=?, payment_method=?, remark=?, attachments_json=?, reminders_json=?, status=?, updated_at=? WHERE id=?',
    [data.counterparty, data.subject, data.targetMinor, data.currency || 'CNY', data.dueDate, data.category, JSON.stringify(data.tags || []), data.paymentMethod, data.remark || '', JSON.stringify(data.attachments || []), JSON.stringify(data.reminders || []), data.status ?? null, nowISO(), id]
  );
  await outbox('bill', id, 'update', data);
  return { ...data, id };
}
export async function deleteBill(id) {
  await db.run('UPDATE bills SET deleted_at=? WHERE id=?', [nowISO(), id]);
  await outbox('bill', id, 'delete', null);
}

// --- counterparties (writes) ---------------------------------------------
export async function createCounterparty(data) {
  const id = data.id || newId();
  const contact = { ...data, id, note: data.note ?? '' };
  await db.transaction(async (tx) => {
    await tx.run(
      'INSERT INTO counterparties (id, owner_id, name, short, role, type, contact, phone, email, country, region, address, note, status, receivable, payable, last, color, initial) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [id, OWNER, data.name, data.short, data.role, data.type, data.contact, data.phone, data.email, data.country || 'China', data.region || 'Other', data.address, contact.note, data.status || 'Active', data.receivable || 0, data.payable || 0, data.last || 'None', data.color || 'blue', data.initial || (data.name || 'N')[0]]
    );
    await outbox('counterparty', id, 'create', contact, tx);
  });
  return contact;
}
export async function updateCounterparty(id, data) {
  await db.transaction(async (tx) => {
    await tx.run(
      'UPDATE counterparties SET name=?, short=?, role=?, type=?, contact=?, phone=?, email=?, country=?, region=?, address=?, note=COALESCE(?, note), status=?, updated_at=? WHERE id=?',
      [data.name, data.short, data.role, data.type, data.contact, data.phone, data.email, data.country, data.region, data.address, data.note, data.status, nowISO(), id]
    );
    await outbox('counterparty', id, 'update', data, tx);
  });
  return { ...data, id };
}
export async function setCounterpartyStatus(id, status) {
  await db.run('UPDATE counterparties SET status=?, updated_at=? WHERE id=?', [status, nowISO(), id]);
  await outbox('counterparty', id, 'update', { status });
}
export async function deleteCounterparty(id) {
  await db.run('UPDATE counterparties SET deleted_at=? WHERE id=?', [nowISO(), id]);
  await outbox('counterparty', id, 'delete', null);
}

// --- accounts (writes) ----------------------------------------------------
export async function createAccount(data) {
  const id = data.id || newId();
  await db.run(
    'INSERT INTO fund_accounts (id, owner_id, name, type, currency, opening, status, color, initial) VALUES (?,?,?,?,?,?,?,?,?)',
    [id, OWNER, data.name, data.type, data.currency, data.opening, data.status || 'Active', data.color || 'blue', data.initial || (data.name || 'N')[0]]
  );
  await outbox('account', id, 'create', { ...data, id });
  return { ...data, id };
}
export async function updateAccount(id, data) {
  await db.run(
    'UPDATE fund_accounts SET name=?, type=?, currency=?, opening=?, status=?, updated_at=? WHERE id=?',
    [data.name, data.type, data.currency, data.opening, data.status, nowISO(), id]
  );
  await outbox('account', id, 'update', data);
  return { ...data, id };
}
export async function setAccountStatus(id, status) {
  await db.run('UPDATE fund_accounts SET status=?, updated_at=? WHERE id=?', [status, nowISO(), id]);
  await outbox('account', id, 'update', { status });
}
export async function deleteAccount(id) {
  await db.run('UPDATE fund_accounts SET deleted_at=? WHERE id=?', [nowISO(), id]);
  await outbox('account', id, 'delete', null);
}

export async function listTransactions() {
  const rows = await db.query(`SELECT t.*, b.bill_no, b.subject,
    COALESCE(t.currency, b.currency, a.currency, 'CNY') AS currency
    FROM transactions t LEFT JOIN bills b ON b.id=t.bill_id
    LEFT JOIN fund_accounts a ON a.id=t.account_id
    WHERE t.deleted_at IS NULL ORDER BY t.occurred_at DESC, t.created_at DESC`);
  return rows.map(mapTx);
}

// --- transactions (writes) ------------------------------------------------
async function transactionValues(connection, data, existing) {
  if (!Number.isSafeInteger(data.amountMinor) || data.amountMinor <= 0) throw new Error('Amount must be positive with up to two decimal places.');
  if (!['INCOME', 'EXPENSE'].includes(data.direction)) throw new Error('Select a transaction direction.');
  if (!data.occurredAt || !Number.isFinite(Date.parse(data.occurredAt))) throw new Error('Enter a valid transaction date and time.');
  if (data.paymentMethod && !['Cash', 'Transfer'].includes(data.paymentMethod)) throw new Error('Invalid payment method.');

  const accounts = await connection.query('SELECT * FROM fund_accounts WHERE deleted_at IS NULL');
  const accountId = data.accountId || resolveAccountId(data.account, accounts) || null;
  const account = accounts.find(a => a.id === accountId);
  const currency = data.currency || account?.currency || 'CNY';
  const sameAccount = existing && existing.account_id === accountId;
  if (data.accountId && (!account || account.status !== 'Active') && !sameAccount) throw new Error('Select an active account.');
  if (account && account.currency !== currency) throw new Error('The transaction and account currencies must match.');

  const billId = data.billId || null;
  if (billId) {
    const [bill] = await connection.query(
      `SELECT b.*, COALESCE((SELECT SUM(t.amount_minor) FROM transactions t
        WHERE t.bill_id=b.id AND t.direction=? AND t.status='ACTIVE'
          AND t.deleted_at IS NULL AND (? IS NULL OR t.id<>?)), 0) AS paid
        FROM bills b WHERE b.id=? AND b.deleted_at IS NULL`,
      [data.direction, existing?.id, existing?.id, billId],
    );
    if (!bill || (bill.status === 'cancelled' && existing?.bill_id !== billId)) throw new Error('The linked bill is unavailable.');
    if (bill.currency !== currency || (bill.direction === 'receivable' ? 'INCOME' : 'EXPENSE') !== data.direction) throw new Error('The transaction direction and currency must match the bill.');
    if ((existing?.status || data.status || 'ACTIVE') === 'ACTIVE' && data.amountMinor > bill.target_minor - bill.paid) {
      throw new Error('The amount cannot exceed the remaining bill balance.');
    }
  }
  const accountName = account?.name || (sameAccount ? existing.account : data.account) || '';
  return { accountId, values: [
    billId, accountId, accountName, data.occurredAt, data.amountMinor, data.direction, data.transactionType,
    currency, data.bank || '', data.paymentMethod || '', data.payer || '', data.payee || '',
    data.reference || '', data.remark || '',
  ] };
}

export async function createTransaction(data) {
  const id = data.id || newId();
  const status = data.status || 'ACTIVE';
  return db.transaction(async (connection) => {
    const { accountId, values } = await transactionValues(connection, data);
    await connection.run(
      `INSERT INTO transactions (bill_id, account_id, account, occurred_at, amount_minor, direction,
        transaction_type, currency, bank, payment_method, payer, payee, reference, remark, id, owner_id, status)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [...values, id, OWNER, status],
    );
    await outbox('transaction', id, 'create', { ...data, id, accountId }, connection);
    return { ...data, id, accountId };
  });
}

export async function updateTransaction(id, data) {
  return db.transaction(async (connection) => {
    const [existing] = await connection.query('SELECT * FROM transactions WHERE id=? AND deleted_at IS NULL', [id]);
    if (!existing) throw new Error('This transaction is unavailable.');
    if (existing.status === 'VOIDED') throw new Error('Voided transactions cannot be edited.');
    const { accountId, values } = await transactionValues(connection, data, existing);
    await connection.run(
      `UPDATE transactions SET bill_id=?, account_id=?, account=?, occurred_at=?, amount_minor=?, direction=?,
        transaction_type=?, currency=?, bank=?, payment_method=?, payer=?, payee=?, reference=?, remark=?,
        updated_at=? WHERE id=?`,
      [...values, nowISO(), id],
    );
    await outbox('transaction', id, 'update', { ...data, id, accountId }, connection);
    return { ...data, id, accountId };
  });
}

export async function deleteTransaction(id) {
  await db.transaction(async (connection) => {
    const [existing] = await connection.query('SELECT id FROM transactions WHERE id=? AND deleted_at IS NULL', [id]);
    if (!existing) return;
    const timestamp = nowISO();
    await connection.run('UPDATE transactions SET deleted_at=?, updated_at=? WHERE id=?', [timestamp, timestamp, id]);
    await outbox('transaction', id, 'delete', null, connection);
  });
}

export async function voidTransaction(id) {
  await db.transaction(async (connection) => {
    await connection.run("UPDATE transactions SET status='VOIDED', updated_at=? WHERE id=?", [nowISO(), id]);
    await outbox('transaction', id, 'update', { status: 'VOIDED' }, connection);
  });
}

// --- dashboard ------------------------------------------------------------
// Dashboard amounts are stored in minor units and grouped by currency before
// producing totals, chart percentages and daily buckets.
export async function getDashboard(start = '1900-01-01', end = '2999-12-31') {
  const inRange = (day) => day && day >= start && day <= end;
  const rows = await db.query(
    `SELECT t.*, COALESCE(t.currency,b.currency,a.currency,'CNY') AS dashboard_currency,
            COALESCE(b.category,'Uncategorized') AS category, COALESCE(b.counterparty,'Other contacts') AS counterparty
     FROM transactions t LEFT JOIN bills b ON b.id=t.bill_id
     LEFT JOIN fund_accounts a ON a.id=t.account_id
     WHERE t.status='ACTIVE' AND t.deleted_at IS NULL`
  );
  const tx = rows.map((row) => ({ ...row, day: localDateKey(row.occurred_at) })).filter((row) => inRange(row.day));
  const billRows = await db.query(
    `SELECT b.*, COALESCE((SELECT SUM(t.amount_minor) FROM transactions t WHERE t.bill_id=b.id
      AND t.status='ACTIVE' AND t.deleted_at IS NULL
      AND t.direction=CASE b.direction WHEN 'receivable' THEN 'INCOME' ELSE 'EXPENSE' END),0) AS paid
     FROM bills b
     WHERE b.deleted_at IS NULL AND b.direction IN ('receivable','payable') AND COALESCE(b.status,'')!='cancelled'`
  );
  const bills = billRows.filter((bill) => inRange(localDateKey(bill.due_date || bill.created_at)));
  const accounts = await db.query('SELECT DISTINCT currency FROM fund_accounts WHERE deleted_at IS NULL');
  const currencies = [...new Set([
    'CNY', ...accounts.map((account) => account.currency), ...tx.map((row) => row.dashboard_currency),
    ...bills.map((bill) => bill.currency || 'CNY'),
  ])].sort();
  const byCurrency = Object.fromEntries(currencies.map((currency) => [
    currency, summarizeDashboard(tx.filter((row) => row.dashboard_currency === currency),
      bills.filter((bill) => (bill.currency || 'CNY') === currency)),
  ]));
  return { ...byCurrency.CNY, transactions: tx.length, byCurrency };
}

function summarizeDashboard(tx, bills) {
  const grouped = (rows, key) => {
    const sums = new Map();
    let total = 0;
    for (const row of rows) {
      total += row.amount_minor;
      sums.set(row[key], (sums.get(row[key]) || 0) + row.amount_minor);
    }
    return [...sums].sort((a, b) => b[1] - a[1]).map(([label, minor]) =>
      [label, total ? Math.round(minor / total * 1000) / 10 : 0]);
  };
  const daily = (rows) => {
    const sums = new Map();
    for (const row of rows) sums.set(row.day, (sums.get(row.day) || 0) + row.amount_minor);
    return Object.fromEntries([...sums].map(([day, minor]) => [day, minor / 100]));
  };
  const dailyBy = (rows, key) => {
    const byLabel = new Map();
    for (const row of rows) {
      if (!byLabel.has(row[key])) byLabel.set(row[key], []);
      byLabel.get(row[key]).push(row);
    }
    return Object.fromEntries([...byLabel].map(([label, entries]) => [label, daily(entries)]));
  };

  const income = tx.filter((r) => r.direction === 'INCOME');
  const expense = tx.filter((r) => r.direction === 'EXPENSE');
  const balance = (dir) => bills.filter((b) => b.direction === dir).reduce((s, b) => s + Math.max(0, b.target_minor - b.paid), 0);

  const outstanding = (dir, key) => grouped(
    bills.filter((b) => b.direction === dir).map((b) => ({ amount_minor: Math.max(0, b.target_minor - b.paid), category: b.category || 'Uncategorized', counterparty: b.counterparty || 'Other contacts' })),
    key
  );

  return {
    income: income.reduce((s, r) => s + r.amount_minor, 0) / 100,
    expense: expense.reduce((s, r) => s + r.amount_minor, 0) / 100,
    receivable: balance('receivable') / 100,
    payable: balance('payable') / 100,
    transactions: tx.length,
    incomeTrend: daily(income), expenseTrend: daily(expense),
    incomeCategoryTrend: dailyBy(income, 'category'), expenseCategoryTrend: dailyBy(expense, 'category'),
    incomeLabelTrend: dailyBy(income, 'counterparty'), expenseLabelTrend: dailyBy(expense, 'counterparty'),
    incomeCategories: grouped(income, 'category'), incomeLabels: grouped(income, 'counterparty'),
    expenseCategories: grouped(expense, 'category'), expenseLabels: grouped(expense, 'counterparty'),
    receivableCategories: outstanding('receivable', 'category'), receivableLabels: outstanding('receivable', 'counterparty'),
    payableCategories: outstanding('payable', 'category'), payableLabels: outstanding('payable', 'counterparty'),
  };
}
