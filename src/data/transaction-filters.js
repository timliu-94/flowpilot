import { localDateKey } from './local-date.js';

// Pure filtering keeps combined criteria consistent across list and totals.
export function filterTransactions(rows, f = {}) {
 const includes=(value,query)=>!query||String(value||'').toLowerCase().includes(query.toLowerCase());
 return rows.filter(t=>{
 const day = localDateKey(t.occurredAt);
 return ['direction','status','currency','paymentMethod','accountId'].every(key=>!f[key]||t[key]===f[key])
 && ['bank','payer','payee'].every(key=>includes(t[key],f[key]))
 && includes([t.billNo,t.subject].join(' '),f.bill)
 && includes([t.id,t.reference,t.account,t.bank,t.payer,t.payee,t.billNo,t.subject,t.remark].join(' '),f.query)
 && (!f.start||day>=f.start)&&(!f.end||day<=f.end)
 && (f.min==null||f.min===''||t.amountMinor>=Math.round(Number(f.min)*100))
 && (f.max==null||f.max===''||t.amountMinor<=Math.round(Number(f.max)*100));
 });
}
