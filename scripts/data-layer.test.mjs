// Throwaway verification of the data layer against node:sqlite (real SQLite).
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { filterTransactions } from '../src/data/transaction-filters.js';
import * as repo from '../src/data/repo.js';
import { SCHEMA_SQL } from '../src/data/schema.js';

function createAdapter(database) {
  let pending = Promise.resolve();
  const connection = {
    async exec(sql) { database.exec(sql); },
    async query(sql, params = []) { return database.prepare(sql).all(...params); },
    async run(sql, params = []) { database.prepare(sql).run(...params); },
    transaction(work) {
      const result = pending.then(async () => {
        database.exec('BEGIN IMMEDIATE');
        try {
          const value = await work(connection);
          database.exec('COMMIT');
          return value;
        } catch (error) {
          database.exec('ROLLBACK');
          throw error;
        }
      });
      pending = result.catch(() => {});
      return result;
    },
  };
  return connection;
}

const raw = new DatabaseSync(':memory:');
const adapter = createAdapter(raw);

let failures = 0;
const eq = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failures++; console.log(`✗ ${label}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); }
  else console.log(`✓ ${label}`);
};

await repo.init(adapter);

// seed counts
eq('accounts seeded', (await repo.listAccounts()).length, 3);
eq('counterparties seeded', (await repo.listCounterparties()).length, 5);
eq('bills seeded', (await repo.listBills()).length, 6);

// balance recompute (opening + active flows, fen)
const byId = Object.fromEntries((await repo.listAccounts()).map((a) => [a.id, a.balance]));
eq('acc-1 balance', byId['acc-1'], 12580000 + 5000000 - 3000000); // 14580000
eq('acc-2 balance', byId['acc-2'], 8640000 + 2000000 - 2000000);  // 8640000
eq('acc-3 balance', byId['acc-3'], 1267000 - 360000);             // 907000

// dashboard totals (yuan)
const d = await repo.getDashboard('1900-01-01', '2999-12-31');
eq('dashboard income', d.income, 70000);
eq('dashboard expense', d.expense, 53600);
eq('dashboard receivable', d.receivable, 90000);
eq('dashboard payable', d.payable, 42800);
eq('dashboard tx count', d.transactions, 5);

// new transaction resolves account_id and moves balance
await repo.createTransaction({ billId: null, account: 'Harbor Bank (ending in 6621)', occurredAt: '2026-11-10', amountMinor: 100000, direction: 'INCOME', transactionType: 'DIRECT_INCOME' });
eq('acc-1 after +1000', (await repo.listAccounts()).find((a) => a.id === 'acc-1').balance, 14580000 + 100000);

// void excludes from balance
const tx = await repo.createTransaction({ billId: null, account: 'Cash on Hand', occurredAt: '2026-11-10', amountMinor: 50000, direction: 'EXPENSE', transactionType: 'DIRECT_EXPENSE' });
eq('acc-3 after -500', (await repo.listAccounts()).find((a) => a.id === 'acc-3').balance, 907000 - 50000);
await repo.voidTransaction(tx.id);
eq('acc-3 after void', (await repo.listAccounts()).find((a) => a.id === 'acc-3').balance, 907000);

// soft delete bill
await repo.deleteBill('bill-r3');
eq('bill soft-deleted', (await repo.listBills()).some((b) => b.id === 'bill-r3'), false);

// create + update counterparty
const contactNote = '周五联系\nUse the <billing> address';
const cp = await repo.createCounterparty({
  name: 'Test Customer', role: 'Customer', type: 'Company', note: contactNote,
});
eq('counterparty created with id', typeof cp.id === 'string' && cp.id.length > 0, true);
eq('counterparties now 6', (await repo.listCounterparties()).length, 6);
eq('contact note is stored', (await repo.listCounterparties()).find(c => c.id === cp.id).note, contactNote);
await repo.updateCounterparty(cp.id, { ...cp, note: 'Updated note' });
eq('contact note can be edited', (await repo.listCounterparties()).find(c => c.id === cp.id).note, 'Updated note');
await repo.updateCounterparty(cp.id, { ...cp, note: '' });
eq('contact note can be cleared', (await repo.listCounterparties()).find(c => c.id === cp.id).note, '');
await repo.deleteCounterparty(cp.id);
eq('counterparties back to 5', (await repo.listCounterparties()).length, 5);

// outbox recorded mutations
const [{ n }] = adapter.query ? await adapter.query('SELECT COUNT(*) AS n FROM outbox') : [{ n: 0 }];
eq('outbox has entries', Number(n) > 0, true);

// Full transaction metadata survives SQLite round-trip, with account balance effects.
const full = await repo.createTransaction({ accountId:'acc-1', amountMinor:12345, direction:'EXPENSE', transactionType:'DIRECT_EXPENSE', occurredAt:'2026-11-16T04:00:00Z', currency:'CNY', bank:'Harbor Bank', paymentMethod:'Transfer', payer:'Our Company', payee:'Vendor', reference:'REF-TEST', remark:'Test notes' });
const saved = (await repo.listTransactions()).find(t=>t.id===full.id);
eq('transaction metadata round-trip', [saved.currency,saved.bank,saved.paymentMethod,saved.payer,saved.payee,saved.reference,saved.remark], ['CNY','Harbor Bank','Transfer','Our Company','Vendor','REF-TEST','Test notes']);
eq('expense reduces account balance', (await repo.listAccounts()).find(a=>a.id==='acc-1').balance,14680000-12345);
eq('combined filters', filterTransactions([saved], {currency:'CNY',direction:'EXPENSE',paymentMethod:'Transfer',payer:'Our',payee:'Ven',bank:'Harbor',start:'2026-11-16',end:'2026-11-16',min:'123.45',max:'123.45',query:'REF-TEST'}).length,1);
eq('mismatched filter', filterTransactions([saved], {paymentMethod:'Cash'}).length,0);
for (const [label, patch] of [['currency mismatch',{currency:'USD'}], ['negative amount',{amountMinor:-1}], ['bill direction mismatch',{billId:'bill-r1',direction:'EXPENSE'}]]) {
 let rejected=false;
 try { await repo.createTransaction({accountId:'acc-1',currency:'CNY',amountMinor:100,direction:'INCOME',transactionType:'DIRECT_INCOME',occurredAt:'2026-11-16',...patch}); } catch { rejected=true; }
 eq(label,rejected,true);
}

const isolatedDate = '2024-07-31';
const otherCurrency = await repo.createAccount({ name: 'US Dollar Account', type: 'Cash', currency: 'USD', opening: 0 });
const add = (data = {}) => repo.createTransaction({
  accountId: 'acc-3', direction: 'INCOME', transactionType: 'DIRECT_INCOME',
  amountMinor: 1250, occurredAt: isolatedDate, ...data,
});
await add();
await add({ accountId: otherCurrency.id, amountMinor: 800 });
const isolated = await repo.getDashboard(isolatedDate, isolatedDate);
eq('CNY and USD dashboard totals remain separate',
  [isolated.byCurrency.CNY.income, isolated.byCurrency.USD.income], [12.5, 8]);
eq('chart values and day totals remain separate',
  [isolated.byCurrency.USD.incomeLabels, isolated.byCurrency.USD.incomeTrend],
  [[['Other contacts', 100]], { [isolatedDate]: 8 }]);

process.env.TZ = 'Asia/Shanghai';
const afterMidnight = await add({ amountMinor: 199, occurredAt: '2024-07-31T16:30:00Z' });
const localDay = '2024-08-01';
eq('dashboard local day matches transaction filters',
  [(await repo.getDashboard(localDay, localDay)).byCurrency.CNY.incomeTrend,
    filterTransactions([afterMidnight], { start: localDay, end: localDay }).length],
  [{ [localDay]: 1.99 }, 1]);

for (const [direction, movement, type] of [
  ['receivable', 'INCOME', 'BILL_RECEIPT'], ['payable', 'EXPENSE', 'BILL_PAYMENT'],
]) {
  const bill = await repo.createBill({ billNo: `QA-${direction}`, direction, targetMinor: 10000, currency: 'CNY' });
  const payment = () => add({ billId: bill.id, amountMinor: 6000, direction: movement, transactionType: type });
  const attempts = await Promise.allSettled([payment(), payment()]);
  eq(`only one concurrent ${direction} movement succeeds`, attempts.map((attempt) => attempt.status),
    ['fulfilled', 'rejected']);
  assert.match(attempts[1].reason.message, /cannot exceed the remaining bill balance/);
  eq(`rejected ${direction} movement is not recorded`,
    (await repo.listTransactions()).filter((row) => row.billId === bill.id).map((row) => row.amountMinor), [6000]);
  await repo.voidTransaction(attempts[0].value.id);
  const retried = await payment();
  eq(`voided ${direction} movement frees the available amount`, retried.amountMinor, 6000);
}

const sourceBill = await repo.createBill({ billNo: 'QA-edit-source', direction: 'receivable', targetMinor: 10000 });
const targetBill = await repo.createBill({ billNo: 'QA-edit-target', direction: 'receivable', targetMinor: 10000 });
await add({ billId: sourceBill.id, amountMinor: 4000, transactionType: 'BILL_RECEIPT' });
const editable = await add({ billId: sourceBill.id, amountMinor: 5000, transactionType: 'BILL_RECEIPT' });
await repo.updateTransaction(editable.id, { ...editable, amountMinor: 6000 });
await assert.rejects(repo.updateTransaction(editable.id, { ...editable, amountMinor: 6001 }), /remaining bill balance/);
const balances = async () => {
  const accounts = await repo.listAccounts();
  return ['acc-3', 'acc-1'].map(id => accounts.find(account => account.id === id).balance);
};
const beforeMove = await balances();
await repo.updateTransaction(editable.id, { ...editable, billId: targetBill.id, accountId: 'acc-1', amountMinor: 7000 });
const amountsOnBills = async () => {
  const bills = await repo.listBills();
  return [sourceBill, targetBill].map(({ id }) => bills.find(bill => bill.id === id).transactions.map(tx => tx.amountMinor));
};
eq('editing a transaction updates both bill and account balances', [await amountsOnBills(), await balances()],
  [[[4000], [7000]], [beforeMove[0] - 6000, beforeMove[1] + 7000]]);
await repo.deleteTransaction(editable.id);
await repo.deleteTransaction(editable.id);
eq('deleting a transaction removes it from the list and releases its balances',
  [(await repo.listTransactions()).some(transaction => transaction.id === editable.id), await amountsOnBills(), await balances()],
  [false, [[4000], []], [beforeMove[0] - 6000, beforeMove[1]]]);
await assert.rejects(repo.updateTransaction(editable.id, editable), /unavailable/);

raw.exec(`CREATE TRIGGER reject_transaction_outbox BEFORE INSERT ON outbox
  WHEN NEW.entity='transaction' BEGIN SELECT RAISE(ABORT, 'QA outbox failure'); END`);
const beforeFailedWrite = (await repo.listAccounts()).find((row) => row.id === 'acc-3').balance;
await assert.rejects(add({ id: 'qa-outbox-rollback' }), /QA outbox failure/);
await assert.rejects(repo.voidTransaction(afterMidnight.id), /QA outbox failure/);
await assert.rejects(repo.updateTransaction(afterMidnight.id, { ...afterMidnight, amountMinor: 200 }), /QA outbox failure/);
await assert.rejects(repo.deleteTransaction(afterMidnight.id), /QA outbox failure/);
eq('failed outbox rolls back both creation and void and leaves the balance unchanged', [
  (await repo.listTransactions()).some((row) => row.id === 'qa-outbox-rollback'),
  (await repo.listTransactions()).find((row) => row.id === afterMidnight.id).status,
  (await repo.listAccounts()).find((row) => row.id === 'acc-3').balance,
], [false, 'ACTIVE', beforeFailedWrite]);
raw.exec('DROP TRIGGER reject_transaction_outbox');

// Exercise a fresh repository instance against values persisted by the previous locale.
const oldDb = new DatabaseSync(':memory:');
oldDb.exec(SCHEMA_SQL);
oldDb.exec('ALTER TABLE counterparties DROP COLUMN note');
oldDb.prepare('INSERT INTO fund_accounts (id,name,type,currency,opening,status,initial) VALUES (?,?,?,?,?,?,?)')
  .run('acc-3', '\u73b0\u91d1\u8d26\u6237', '\u73b0\u91d1', 'CNY', 10000, '\u542f\u7528', '\u73b0');
const customName = '\u81ea\u5b9a\u4e49\u5ba2\u6237';
oldDb.prepare('INSERT INTO counterparties (id,name,role,type,status) VALUES (?,?,?,?,?)')
  .run('custom-contact', customName, '\u5ba2\u6237', '\u516c\u53f8', '\u505c\u7528');
oldDb.prepare('INSERT INTO bills (id,bill_no,direction,subject,target_minor,category,tags_json,payment_method) VALUES (?,?,?,?,?,?,?,?)')
  .run('bill-r1', 'LEGACY-1', 'receivable', '\u4ea7\u54c1\u91c7\u8d2d\u6b3e', 20000,
    '\u9500\u552e\u6536\u5165', JSON.stringify(['\u9879\u76ee']), '\u94f6\u884c\u8f6c\u8d26');
oldDb.prepare('INSERT INTO transactions (id,bill_id,account_id,account,occurred_at,amount_minor,direction,status) VALUES (?,?,?,?,?,?,?,?)')
  .run('legacy-receipt', 'bill-r1', 'acc-3', '\u73b0\u91d1\u8d26\u6237', '2024-08-01', 2500, 'INCOME', 'ACTIVE');
const legacy = await import('../src/data/repo.js?legacy');
await legacy.init(createAdapter(oldDb));
const [oldAccount] = await legacy.listAccounts();
const [oldContact] = await legacy.listCounterparties();
const [oldBill] = await legacy.listBills();
eq('English migration preserves account balance and translates the built-in account',
  [oldAccount.name, oldAccount.type, oldAccount.status, oldAccount.balance], ['Cash on Hand', 'Cash', 'Active', 12500]);
eq('English migration preserves custom text and translates contact options',
  [oldContact.name, oldContact.role, oldContact.type, oldContact.status], [customName, 'Customer', 'Company', 'Inactive']);
eq('existing contacts gain an empty note', oldContact.note, '');
eq('English migration translates demo bills and their linked transaction accounts',
  [oldBill.subject, oldBill.category, oldBill.tags, oldBill.paymentMethod, oldBill.transactions[0].account],
  ['Product purchase', 'Sales revenue', ['Project'], 'Bank transfer', 'Cash on Hand']);
oldDb.close();

console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
