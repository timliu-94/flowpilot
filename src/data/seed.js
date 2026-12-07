export const DEFAULT_COMPANY_NAME = 'CloudBridge Trading Ltd.';

// Default/sample data, ported from the former in-app `defaultBillDirectory`,
// `contactDirectory` and `defaultAccounts`. This is the single source of seed
// data now (server.py's lighter seed is retired). Amounts are minor units.
function dateFromToday(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Account openings are expressed here in minor units (fen). e.g. 12580000 = ¥125,800.00
export const SEED_ACCOUNTS = [
  { id: 'acc-1', name: 'Harbor Bank', type: 'Bank', currency: 'CNY', opening: 12580000, status: 'Active', color: 'red', initial: 'H' },
  { id: 'acc-2', name: 'Summit Bank', type: 'Bank', currency: 'CNY', opening: 8640000, status: 'Active', color: 'red', initial: 'S' },
  { id: 'acc-3', name: 'Cash on Hand', type: 'Cash', currency: 'CNY', opening: 1267000, status: 'Active', color: 'amber', initial: 'C' },
];

export const SEED_COUNTERPARTIES = [
  { id: 'cp-1', name: 'Skyline Technologies Ltd.', short: 'Skyline Tech', role: 'Customer', type: 'Company', contact: 'Alex Lin', phone: '138****2088', email: 'lin@tiancheng.cn', country: 'China', region: 'East China', address: 'Xihu District, Hangzhou', status: 'Active', receivable: 80000, payable: 0, last: '2026-11-08', color: 'red', initial: 'S' },
  { id: 'cp-2', name: 'Prime Goods Trading', short: 'Prime Goods', role: 'Vendor', type: 'Company', contact: 'Morgan Zhou', phone: '139****3366', email: 'zhou@youpin.cn', country: 'China', region: 'East China', address: 'Choucheng, Yiwu', status: 'Active', receivable: 0, payable: 68000, last: '2026-11-07', color: 'amber', initial: 'P' },
  { id: 'cp-3', name: 'Nebula Technologies', short: 'Nebula Tech', role: 'Customer', type: 'Company', contact: 'Taylor Wang', phone: '137****5201', email: 'wang@xingyun.cn', country: 'China', region: 'East China', address: 'Binjiang District, Hangzhou', status: 'Active', receivable: 30000, payable: 0, last: '2026-11-05', color: 'blue', initial: 'N' },
  { id: 'cp-4', name: 'Union Industries', short: 'Union Industries', role: 'Customer and vendor', type: 'Company', contact: 'Casey Chen', phone: '136****8812', email: 'chen@lianchuang.cn', country: 'China', region: 'East China', address: 'Pudong, Shanghai', status: 'Active', receivable: 0, payable: 0, last: '2026-10-28', color: 'purple', initial: 'U' },
  { id: 'cp-5', name: 'Horizon Studio', short: 'Horizon Studio', role: 'Customer', type: 'Individual', contact: 'Jordan Zhao', phone: '150****0199', email: 'zhao@example.com', country: 'China', region: 'South China', address: 'Nanshan District, Shenzhen', status: 'Inactive', receivable: 12000, payable: 0, last: '2026-09-15', color: 'emerald', initial: 'H' },
];

// Bills carry their transactions inline (as the app models them). tx direction /
// transaction_type are derived from the bill direction at seed time.
export const SEED_BILLS = [
  { id: 'bill-r1', billNo: 'AR20261001001', direction: 'receivable', counterparty: 'Skyline Technologies Ltd.', subject: 'Product purchase', targetMinor: 5000000, currency: 'CNY', dueDate: dateFromToday(-1), category: 'Sales revenue', tags: ['Project'], paymentMethod: 'Bank transfer', remark: 'Payment is due in two installments under the contract.', attachments: [], reminders: [{ id: 'rem-r1', type: '3d', customAt: '' }], transactions: [{ id: 'tx-r1-1', occurredAt: dateFromToday(-12), account: 'Summit Bank (ending in 8812)', amountMinor: 2000000, status: 'ACTIVE' }], status: null, createdAt: '2026-10-01T09:00:00.000Z', updatedAt: '2026-10-01T09:00:00.000Z' },
  { id: 'bill-r2', billNo: 'AR20261018001', direction: 'receivable', counterparty: 'Prime Goods Trading', subject: 'Equipment purchase', targetMinor: 8000000, currency: 'CNY', dueDate: dateFromToday(10), category: 'Sales revenue', tags: ['Project', 'Production'], paymentMethod: 'Bank transfer', remark: '', attachments: [], reminders: [{ id: 'rem-r2', type: '7d', customAt: '' }], transactions: [{ id: 'tx-r2-1', occurredAt: dateFromToday(-5), account: 'Harbor Bank (ending in 6621)', amountMinor: 5000000, status: 'ACTIVE' }], status: null, createdAt: '2026-10-18T09:00:00.000Z', updatedAt: '2026-10-18T09:00:00.000Z' },
  { id: 'bill-r3', billNo: 'AR20261101001', direction: 'receivable', counterparty: 'Nebula Technologies', subject: 'Technical service fees', targetMinor: 3000000, currency: 'CNY', dueDate: dateFromToday(7), category: 'Service revenue', tags: ['Services'], paymentMethod: 'Bank transfer', remark: '', attachments: [], reminders: [{ id: 'rem-r3', type: '0d', customAt: '' }], transactions: [], status: null, createdAt: '2026-11-01T09:00:00.000Z', updatedAt: '2026-11-01T09:00:00.000Z' },
  { id: 'bill-p1', billNo: 'AP20261102001', direction: 'payable', counterparty: 'CloudBridge Logistics Ltd.', subject: 'Warehousing fees', targetMinor: 1280000, currency: 'CNY', dueDate: dateFromToday(5), category: 'Operating expenses', tags: ['Operations'], paymentMethod: 'Bank transfer', remark: '', attachments: [], reminders: [{ id: 'rem-p1', type: '3d', customAt: '' }], transactions: [], status: null, createdAt: '2026-11-02T09:00:00.000Z', updatedAt: '2026-11-02T09:00:00.000Z' },
  { id: 'bill-p2', billNo: 'AP20261005001', direction: 'payable', counterparty: 'Harbor Office Supplies Ltd.', subject: 'Office supplies purchase', targetMinor: 360000, currency: 'CNY', dueDate: dateFromToday(-10), category: 'Purchasing expenses', tags: ['Purchasing', 'Operations'], paymentMethod: 'Bank transfer', remark: '', attachments: [], reminders: [], transactions: [{ id: 'tx-p2-1', occurredAt: dateFromToday(-8), account: 'Cash on Hand', amountMinor: 360000, status: 'ACTIVE' }], status: null, createdAt: '2026-10-05T09:00:00.000Z', updatedAt: '2026-10-05T09:00:00.000Z' },
  { id: 'bill-p3', billNo: 'AP20261015001', direction: 'payable', counterparty: 'Prime Supply Chain Ltd.', subject: 'Raw materials purchase', targetMinor: 8000000, currency: 'CNY', dueDate: dateFromToday(12), category: 'Purchasing expenses', tags: ['Purchasing', 'Production'], paymentMethod: 'Bank transfer', remark: 'Main materials purchase, payable in three installments under the contract.', attachments: [], reminders: [{ id: 'rem-p3', type: '7d', customAt: '' }], transactions: [{ id: 'tx-p3-1', occurredAt: dateFromToday(-9), account: 'Harbor Bank (ending in 6621)', amountMinor: 3000000, status: 'ACTIVE' }, { id: 'tx-p3-2', occurredAt: dateFromToday(-3), account: 'Summit Bank (ending in 8812)', amountMinor: 2000000, status: 'ACTIVE' }], status: null, createdAt: '2026-10-15T09:00:00.000Z', updatedAt: '2026-10-15T09:00:00.000Z' },
];

// Best-effort match a free-text transaction account label to a fund account by
// name prefix (e.g. "Harbor Bank (ending in 6621)" -> account named "Harbor Bank").
export function resolveAccountId(label, accounts) {
  if (!label) return null;
  const hit = accounts.find((a) => label.startsWith(a.name));
  return hit ? hit.id : null;
}
