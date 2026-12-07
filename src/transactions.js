import * as repo from './data/repo.js';
import { filterTransactions } from './data/transaction-filters.js';
let ctx, transactions = [], accounts = [], bills = [], query = '', initialized = false;
let editedTransaction = null;
let detailSourceBillId = null;
const el = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const types = { BILL_RECEIPT: 'Bill receipt', BILL_PAYMENT: 'Bill payment', DIRECT_INCOME: 'Direct income', DIRECT_EXPENSE: 'Direct expense' };
const billDirection = bill => bill.direction === 'receivable' ? 'INCOME' : 'EXPENSE';
const money = t => `${t.currency} ${(t.amountMinor / 100).toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2})}`;
const date = value => value?.length === 10 ? value : new Date(value).toLocaleString('en-US', {hour12:false});
const control = 'w-full min-w-0 rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-700';
const options = values => values.map(([value, label]) => `<option value="${escape(value)}">${escape(label)}</option>`).join('');
const field = (label, input) => `<label class="block space-y-1 text-xs text-slate-500"><span>${label}</span>${input}</label>`;
const input = (id, type='text', extra='') => `<input id="${id}" type="${type}" class="${control}" ${extra}>`;
const select = (id, values, extra='') => `<select id="${id}" class="${control}" ${extra}>${options(values)}</select>`;
const filterFields = [
 ['direction','Direction', [['','All directions'],['INCOME','Income'],['EXPENSE','Expense']]],
 ['status','Transaction status',[['','All statuses'],['ACTIVE','Active'],['VOIDED','Voided']]],
 ['currency','Currency',[['','All currencies'],...['CNY','USD','EUR','HKD','JPY','GBP'].map(v=>[v,v])]],
 ['paymentMethod','Payment method',[['','All payment methods'],['Cash','Cash'],['Transfer','Transfer']]],
 ['bank','Bank'], ['payer','Payer'], ['payee','Payee'], ['bill','Linked bill'],
 ['start','Start date',null,'date'], ['end','End date',null,'date'],
 ['min','Minimum amount',null,'number'], ['max','Maximum amount',null,'number']
];
export function setupTransactions(context) {
 ctx = context;
 const area = el('transaction-area');
 area.innerHTML = `<details class="rounded-2xl bg-white border border-slate-100 p-3"><summary class="cursor-pointer text-xs font-semibold text-slate-700">Filter transactions</summary><form id="tx-filters" class="mt-3 space-y-3"><div class="grid grid-cols-2 gap-3">${filterFields.map(([key,label,values,type])=>field(label,values?select('tx-filter-'+key,values):input('tx-filter-'+key,type||'text',type==='number'?'min="0" step="0.01"':''))).join('')}${field('Accounts',select('tx-filter-accountId',[['','All accounts']]))}${field('Sort by',select('tx-sort',[['new','Newest first'],['old','Oldest first'],['amount','Highest amount first']]))}</div><p id="tx-filter-error" class="text-xs text-red-500" role="status"></p><div class="flex gap-2"><button type="reset" class="flex-1 rounded-lg border border-slate-200 p-2 text-xs">Reset</button><button class="flex-1 rounded-lg bg-brand-600 p-2 text-xs text-white">Apply filters</button></div></form></details><div id="tx-summary" class="text-xs text-slate-500" role="status"></div><div id="tx-list" class="space-y-3"></div>`;
 el('tx-filters').onsubmit = e => { e.preventDefault(); renderTransactions(); };
 el('tx-filters').onreset = () => setTimeout(()=>renderTransactions(),0);
 el('tx-list').onclick = e => { const card=e.target.closest('[data-tx-id]'); if(card) openTransactionDetail(card.dataset.txId); };
 el('transaction-form').onsubmit = saveTransaction;
 el('tx-form-back').onclick = ctx.closeForm;
 el('tx-bill').onchange = syncBill;
 el('tx-type').onchange = () => { if (!editedTransaction) syncParties(); };
 el('tx-account').onchange = () => {
   const account = accounts.find(a => a.id === el('tx-account').value);
   if (!account) return;
   if (!el('tx-bill').value) el('tx-currency').value = account.currency;
   if (account.type === 'Cash') el('tx-method').value = 'Cash';
   el('tx-bank').value = account.type === 'Cash' ? '' : account.name;
 };
 initialized = true;
}
export async function reloadTransactions() {
 [transactions, accounts, bills] = await Promise.all([repo.listTransactions(),repo.listAccounts(),repo.listBills()]);
 const chosen=el('tx-filter-accountId').value;
 el('tx-filter-accountId').innerHTML=options([['','All accounts'],...accounts.map(a=>[a.id,a.name])]);
 el('tx-filter-accountId').value=chosen;
 renderTransactions();
}
export function renderTransactions(search) {
 if(!initialized) return;
 if(search!==undefined) query=search;
 const filters=Object.fromEntries(filterFields.map(([key])=>[key,el('tx-filter-'+key).value.trim()]));
 filters.accountId=el('tx-filter-accountId').value;
 filters.query=query;
 const error = filters.start && filters.end && filters.start>filters.end ? 'The start date must be on or before the end date.' : filters.min && filters.max && Number(filters.min)>Number(filters.max) ? 'The minimum amount must be less than or equal to the maximum amount.' : '';
 el('tx-filter-error').textContent=error;
 if(error) return;
 const rows=filterTransactions(transactions,filters);
 const sort=el('tx-sort').value;
 rows.sort((a,b)=>sort==='amount'?b.amountMinor-a.amountMinor:sort==='old'?a.occurredAt.localeCompare(b.occurredAt):b.occurredAt.localeCompare(a.occurredAt));
 const totals={};
 rows.filter(t=>t.status==='ACTIVE').forEach(t=>{const v=totals[t.currency] ||= {income:0,expense:0};v[t.direction==='INCOME'?'income':'expense']+=t.amountMinor;});
 el('tx-summary').textContent=`${rows.length} ${rows.length === 1 ? 'transaction' : 'transactions'}`+Object.entries(totals).map(([currency,v])=>` · ${currency} Income ${(v.income/100).toFixed(2)} / Expense ${(v.expense/100).toFixed(2)}`).join('');
 el('tx-list').innerHTML=rows.map(t=>`<button type="button" data-tx-id="${escape(t.id)}" class="w-full text-left bg-white p-3.5 rounded-2xl border border-slate-100 shadow-sm hover:border-brand-300"><div class="flex justify-between gap-2 text-xs"><span class="font-semibold text-slate-800">${escape(types[t.transactionType]||'Transactions')}</span><span class="text-slate-400">${t.status==='VOIDED'?'Voided':'Active'}</span></div><div class="mt-3 text-lg font-bold ${t.direction==='INCOME'?'text-emerald-600':'text-amber-600'}">${t.direction==='INCOME'?'+':'−'} ${escape(money(t))}</div><div class="mt-2 text-xs text-slate-500 break-words">${escape(t.payer||'Payer not recorded')} → ${escape(t.payee||'Payee not recorded')}</div><div class="mt-2 flex justify-between gap-2 text-[10px] text-slate-400"><span>${escape(t.account||'Account not recorded')} · ${escape(t.paymentMethod||'Payment method not recorded')}</span><span>${escape(date(t.occurredAt))}</span></div><div class="mt-2 text-[10px] text-slate-400">${escape(t.billNo||'No linked bill')}</div></button>`).join('')||'<p class="py-12 text-center text-xs text-slate-400">No matching transactions</p>';
}
function syncParties(bill) {
 const income = el('tx-type').value === 'INCOME';
 el('tx-payer').value = income ? bill?.counterparty || '' : ctx.company();
 el('tx-payee').value = income ? ctx.company() : bill?.counterparty || '';
}
function syncBill() {
 const bill = bills.find(item => item.id === el('tx-bill').value);
 el('tx-type').disabled = el('tx-currency').disabled = Boolean(bill);
 const selectedAccount = el('tx-account').value;
 const originalAccount = editedTransaction?.accountId;
 const eligibleAccounts = accounts.filter(account =>
   (account.status === 'Active' || account.id === originalAccount) && (!bill || account.currency === bill.currency));
 const legacyAccount = originalAccount && !accounts.some(account => account.id === originalAccount);
 el('tx-account').innerHTML = options([
   ['', 'Select an account'],
   ...eligibleAccounts.map(account => [account.id, `${account.name} · ${account.currency}`]),
   ...(legacyAccount && (!bill || bill.currency === editedTransaction.currency)
     ? [[originalAccount, editedTransaction.account || 'Previous account']] : []),
 ]);
 if (Array.from(el('tx-account').options).some(option => option.value === selectedAccount)) {
   el('tx-account').value = selectedAccount;
 } else {
   el('tx-bank').value = '';
 }
 if (!editedTransaction) el('tx-amount').value = '';
 if (bill) {
   const direction = billDirection(bill);
   el('tx-type').value = direction;
   el('tx-currency').value = bill.currency;
   if (!editedTransaction) {
     const paid = bill.transactions
       .filter(transaction => transaction.direction === direction && transaction.status === 'ACTIVE')
       .reduce((total, transaction) => total + transaction.amountMinor, 0);
     const remaining = bill.targetMinor - paid;
     if (remaining > 0) el('tx-amount').value = (remaining / 100).toFixed(2);
   }
 }
 if (!editedTransaction) syncParties(bill);
}
let formRequest = 0;
function inputDateTime(value) {
 const local = value?.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value ?? Date.now());
 local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
 return local.toISOString().slice(0, 16);
}
export async function openTransactionForm(billId, transactionId) {
 if (!initialized) return;
 const request = ++formRequest;
 const form = el('transaction-form');
 const save = el('tx-save');
 editedTransaction = transactions.find(transaction => transaction.id === transactionId) || null;
 form.reset();
 el('tx-form-title').textContent = editedTransaction ? 'Edit transaction' : 'New transaction';
 for (const [id, key] of [['tx-account', 'accountId'], ['tx-payer', 'payer'], ['tx-payee', 'payee']]) {
   el(id).required = !editedTransaction || Boolean(editedTransaction[key]);
 }
 save.disabled = true;
 el('tx-bill').replaceChildren();
 el('tx-account').replaceChildren();
 try {
   await repo.init();
   const latest = await Promise.all([repo.listAccounts(), repo.listBills()]);
   if (request !== formRequest || el('page-add').classList.contains('hidden')) return;
   [accounts, bills] = latest;
 } catch (error) {
   if (request === formRequest) ctx.showToast('Could not load the transaction form: ' + error.message);
   return;
 }
 el('tx-time').value = inputDateTime(editedTransaction?.occurredAt);
 const availableBills = bills.filter(bill => bill.status !== 'cancelled' || bill.id === editedTransaction?.billId);
 el('tx-bill').innerHTML = options([
   ['', 'No linked bill'],
   ...availableBills.map(bill => [
     bill.id, `${bill.billNo} · ${bill.counterparty} · ${bill.direction === 'receivable' ? 'Receivable' : 'Payable'}`,
   ]),
 ]);
 const bill = availableBills.find(item => item.id === (editedTransaction?.billId || billId));
 if (billId && !bill) {
   ctx.showToast('The linked bill is unavailable.');
   return;
 }
 el('tx-bill').value = bill?.id || '';
 syncBill();
 if (editedTransaction) {
   const transaction = editedTransaction;
   if (transaction.billId && !bill) {
     ctx.showToast('The previous bill is unavailable. Select another bill or keep No linked bill.');
   }
   if (!bill) {
     el('tx-type').value = transaction.direction;
     el('tx-currency').value = transaction.currency;
   }
   el('tx-amount').value = (transaction.amountMinor / 100).toFixed(2);
   el('tx-account').value = transaction.accountId || '';
   for (const [id, key] of [
     ['tx-method', 'paymentMethod'], ['tx-bank', 'bank'], ['tx-payer', 'payer'],
     ['tx-payee', 'payee'], ['tx-reference', 'reference'], ['tx-remark', 'remark'],
   ]) el(id).value = transaction[key] || '';
 }
 save.disabled = false;
}
async function saveTransaction(e) {
 e.preventDefault();
 const button = el('tx-save');
 if (button.disabled) return;
 const get = id => el(id).value.trim();
 const billId = get('tx-bill') || null;
 const direction = get('tx-type');
 const income = direction === 'INCOME';
 const transactionType = billId ? (income ? 'BILL_RECEIPT' : 'BILL_PAYMENT') : (income ? 'DIRECT_INCOME' : 'DIRECT_EXPENSE');
 const amount = get('tx-amount');
 if (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) return ctx.showToast('Enter an amount greater than zero with up to two decimal places.');
 if (get('tx-method') === 'Transfer' && !get('tx-bank')) return ctx.showToast('Enter a bank for transfers.');
 const previous = editedTransaction;
 const sourceBillId = previous ? detailSourceBillId : null;
 const time = get('tx-time');
 const data = {
   transactionType, direction, billId, accountId: get('tx-account'), amountMinor: Math.round(Number(amount) * 100),
   occurredAt: previous && time === inputDateTime(previous.occurredAt) ? previous.occurredAt : new Date(time).toISOString(),
   currency: get('tx-currency'), bank: get('tx-bank'), paymentMethod: get('tx-method'), payer: get('tx-payer'),
   payee: get('tx-payee'), reference: get('tx-reference'), remark: get('tx-remark'),
 };
 button.disabled = true;
 const request = formRequest;
 let saved;
 try {
   saved = previous ? await repo.updateTransaction(previous.id, data) : await repo.createTransaction(data);
 } catch (error) {
   if (request === formRequest) button.disabled = false;
   ctx.showToast('Could not save: ' + error.message);
   return;
 }
 try {
   await reloadTransactions();
   await ctx.refresh();
   if (request === formRequest && !el('page-add').classList.contains('hidden')) openTransactionDetail(saved.id, sourceBillId);
   ctx.showToast(previous ? 'Transaction updated.' : 'Transaction saved.');
 } catch (error) {
   if (request === formRequest && !el('page-add').classList.contains('hidden')) ctx.switchScreen('bills');
   ctx.showToast('Transaction saved. Could not refresh: ' + error.message);
 }
}
function requestTransactionDeletion(transaction, returnScreen) {
 ctx.confirmDeletion('Delete transaction', `Delete this ${money(transaction)} transaction? Related balances will be updated.`, async () => {
   await repo.deleteTransaction(transaction.id);
   try {
     await reloadTransactions();
     await ctx.refresh();
     ctx.showToast('Transaction deleted.');
   } catch (error) {
     ctx.showToast('Transaction deleted. Could not refresh: ' + error.message);
   }
   ctx.switchScreen(returnScreen);
 });
}
export function openTransactionDetail(id, sourceBillId = null) {
 const t = transactions.find(transaction => transaction.id === id);
 if (!t) return ctx.showToast('This transaction is unavailable.');
 detailSourceBillId = sourceBillId;
 const returnScreen = sourceBillId ? 'detail' : 'bills';
 const back = el('tx-detail-back');
 back.setAttribute('aria-label', sourceBillId ? 'Back to bill' : 'Back to transactions');
 back.onclick = () => ctx.switchScreen(returnScreen);
 ctx.switchScreen('transaction-detail');
 const entries=[['Transaction ID',t.id],['Status',t.status==='VOIDED'?'Voided':'Active'],['Type',types[t.transactionType]],['Amount',money(t)],['Currency',t.currency],['Transaction date',date(t.occurredAt)],['Bank',t.bank],['Accounts',t.account],['Payment method',t.paymentMethod],['Linked bill',t.billNo],['Description',t.subject],['Payer',t.payer],['Payee',t.payee],['Reference number',t.reference],['Notes',t.remark]];
 el('transaction-detail-content').innerHTML=`<div class="bg-white rounded-2xl p-4"><div class="text-center py-4"><div class="text-xs text-slate-400">${t.direction==='INCOME'?'Income':'Expense'}</div><div class="mt-2 text-2xl font-bold ${t.direction==='INCOME'?'text-emerald-600':'text-amber-600'}">${escape(money(t))}</div></div><dl>${entries.map(([label,value])=>`<div class="flex justify-between gap-4 py-3 border-b border-slate-100 text-xs"><dt class="shrink-0 text-slate-400">${label}</dt><dd class="text-right text-slate-700 break-all whitespace-pre-wrap">${escape(value||'Not recorded')}</dd></div>`).join('')}</dl>${t.billId?'<button id="tx-open-bill" class="mt-4 w-full p-3 text-brand-600 text-xs border border-brand-200 rounded-xl">View linked bill</button>':''}</div>`;
 el('tx-edit').classList.toggle('hidden', t.status === 'VOIDED');
 el('tx-edit').onclick = () => ctx.switchScreen('add', null, t.id);
 el('tx-delete').onclick = () => requestTransactionDeletion(t, returnScreen);
 if (t.billId) {
   el('tx-open-bill').onclick = () => {
     if (t.billId === sourceBillId) ctx.switchScreen('detail');
     else ctx.openBillDetail(t.billId);
   };
 }
}
