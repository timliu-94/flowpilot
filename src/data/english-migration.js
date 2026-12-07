// Values written by earlier versions. Translate matched built-in values and
// demo fields while preserving user-entered names, descriptions and balances.
const migrationId = 'english-demo-data-v1';

const accountNames = [
  ["acc-1", [
    ["name", "\u5de5\u5546\u94f6\u884c", "Harbor Bank"],
    ["initial", "\u5de5", "H"]
  ]],
  ["acc-2", [
    ["name", "\u62db\u5546\u94f6\u884c", "Summit Bank"],
    ["initial", "\u62db", "S"]
  ]],
  ["acc-3", [
    ["name", "\u73b0\u91d1\u8d26\u6237", "Cash on Hand"],
    ["initial", "\u73b0", "C"]
  ]],
];

const contactText = [
  ["cp-1", [
    ["name", "\u5929\u6210\u79d1\u6280\u6709\u9650\u516c\u53f8", "Skyline Technologies Ltd."],
    ["short", "\u5929\u6210\u79d1\u6280", "Skyline Tech"],
    ["contact", "\u6797\u7ecf\u7406", "Alex Lin"],
    ["address", "\u676d\u5dde\u5e02\u897f\u6e56\u533a", "Xihu District, Hangzhou"],
    ["initial", "\u5929", "S"]
  ]],
  ["cp-2", [
    ["name", "\u6d59\u6c5f\u4f18\u54c1\u5546\u8d38", "Prime Goods Trading"],
    ["short", "\u4f18\u54c1\u5546\u8d38", "Prime Goods"],
    ["contact", "\u5468\u5148\u751f", "Morgan Zhou"],
    ["address", "\u4e49\u4e4c\u5e02\u7a20\u57ce\u8857\u9053", "Choucheng, Yiwu"],
    ["initial", "\u4f18", "P"]
  ]],
  ["cp-3", [
    ["name", "\u676d\u5dde\u661f\u4e91\u79d1\u6280", "Nebula Technologies"],
    ["short", "\u661f\u4e91\u79d1\u6280", "Nebula Tech"],
    ["contact", "\u738b\u5973\u58eb", "Taylor Wang"],
    ["address", "\u676d\u5dde\u5e02\u6ee8\u6c5f\u533a", "Binjiang District, Hangzhou"],
    ["initial", "\u661f", "N"]
  ]],
  ["cp-4", [
    ["name", "\u4e0a\u6d77\u8054\u521b\u5b9e\u4e1a", "Union Industries"],
    ["short", "\u8054\u521b\u5b9e\u4e1a", "Union Industries"],
    ["contact", "\u9648\u5148\u751f", "Casey Chen"],
    ["address", "\u4e0a\u6d77\u5e02\u6d66\u4e1c\u65b0\u533a", "Pudong, Shanghai"],
    ["initial", "\u8054", "U"]
  ]],
  ["cp-5", [
    ["name", "\u8fdc\u65b9\u5de5\u4f5c\u5ba4", "Horizon Studio"],
    ["short", "\u8fdc\u65b9\u5de5\u4f5c\u5ba4", "Horizon Studio"],
    ["contact", "\u8d75\u8fdc", "Jordan Zhao"],
    ["address", "\u6df1\u5733\u5e02\u5357\u5c71\u533a", "Nanshan District, Shenzhen"],
    ["initial", "\u8fdc", "H"]
  ]],
];

const billText = [
  ["bill-r1", [
    ["counterparty", "\u5929\u6210\u79d1\u6280\u6709\u9650\u516c\u53f8", "Skyline Technologies Ltd."],
    ["subject", "\u4ea7\u54c1\u91c7\u8d2d\u6b3e", "Product purchase"],
    ["remark", "\u6309\u5408\u540c\u7ea6\u5b9a\u5206\u4e24\u671f\u6536\u6b3e\u3002", "Payment is due in two installments under the contract."]
  ]],
  ["bill-r2", [
    ["counterparty", "\u6d59\u6c5f\u4f18\u54c1\u5546\u8d38", "Prime Goods Trading"],
    ["subject", "\u8bbe\u5907\u91c7\u8d2d\u6b3e", "Equipment purchase"]
  ]],
  ["bill-r3", [
    ["counterparty", "\u676d\u5dde\u661f\u4e91\u79d1\u6280", "Nebula Technologies"],
    ["subject", "\u6280\u672f\u670d\u52a1\u8d39", "Technical service fees"]
  ]],
  ["bill-p1", [
    ["counterparty", "\u4e91\u521b\u7269\u6d41\u6709\u9650\u516c\u53f8", "CloudBridge Logistics Ltd."],
    ["subject", "\u4ed3\u50a8\u670d\u52a1\u8d39", "Warehousing fees"]
  ]],
  ["bill-p2", [
    ["counterparty", "\u676d\u5dde\u529e\u516c\u7528\u54c1\u6709\u9650\u516c\u53f8", "Harbor Office Supplies Ltd."],
    ["subject", "\u529e\u516c\u7528\u54c1\u91c7\u8d2d", "Office supplies purchase"]
  ]],
  ["bill-p3", [
    ["counterparty", "\u676d\u5dde\u4f18\u54c1\u4f9b\u5e94\u94fe\u6709\u9650\u516c\u53f8", "Prime Supply Chain Ltd."],
    ["subject", "\u539f\u6750\u6599\u91c7\u8d2d\u6b3e", "Raw materials purchase"],
    ["remark", "\u4e3b\u8981\u539f\u6750\u6599\u6b3e\uff0c\u6309\u5408\u540c\u7ea6\u5b9a\u5206\u4e09\u671f\u652f\u4ed8\u3002", "Main materials purchase, payable in three installments under the contract."]
  ]],
];

const statuses = {
  "\u542f\u7528": "Active",
  "\u505c\u7528": "Inactive",
};

const accountTypes = {
  "\u94f6\u884c": "Bank",
  "\u73b0\u91d1": "Cash",
  "\u5176\u4ed6": "Other",
};

const roles = {
  "\u5ba2\u6237": "Customer",
  "\u4f9b\u5e94\u5546": "Vendor",
  "\u53cc\u91cd\u8eab\u4efd": "Customer and vendor",
};

const contactTypes = {
  "\u516c\u53f8": "Company",
  "\u4e2a\u4eba": "Individual",
  "\u5176\u4ed6": "Other",
  "\u4f01\u4e1a": "Company",
};

const countries = {
  "\u4e2d\u56fd": "China",
};

const regions = {
  "\u5176\u4ed6": "Other",
  "\u534e\u4e1c": "East China",
  "\u534e\u5357": "South China",
};

const billCategories = {
  "\u672a\u5206\u7c7b": "Uncategorized",
  "\u9500\u552e\u6536\u5165": "Sales revenue",
  "\u670d\u52a1\u6536\u5165": "Service revenue",
  "\u91c7\u8d2d\u652f\u51fa": "Purchasing expenses",
  "\u8fd0\u8425\u8d39\u7528": "Operating expenses",
  "\u79df\u91d1": "Rent",
  "\u5176\u4ed6": "Other",
  "\u5176\u4ed6\u6536\u5165": "Other income",
  "\u4eba\u5de5\u6210\u672c": "Labor costs",
};

const billMethods = {
  "\u94f6\u884c\u8f6c\u8d26": "Bank transfer",
  "\u73b0\u91d1": "Cash",
  "\u652f\u4ed8\u5b9d": "Alipay",
  "\u5fae\u4fe1\u652f\u4ed8": "WeChat Pay",
};

const transactionMethods = {
  "\u8f6c\u8d26": "Transfer",
  "\u73b0\u91d1": "Cash",
};

const tags = {
  "\u9879\u76ee": "Project",
  "\u91c7\u8d2d": "Purchasing",
  "\u751f\u4ea7": "Production",
  "\u8fd0\u8425": "Operations",
  "\u670d\u52a1": "Services",
  "\u6a21\u62df\u6570\u636e": "Demo data",
};

const lastActivity = {
  "\u6682\u65e0": "None",
};

const sampleAccountLabels = [
  ["acc-1", [["\u5de5\u5546\u94f6\u884c", "Harbor Bank"], ["\u5de5\u5546\u94f6\u884c\uff08\u5c3e\u53f7 6621\uff09", "Harbor Bank (ending in 6621)"]]],
  ["acc-2", [["\u62db\u5546\u94f6\u884c", "Summit Bank"], ["\u62db\u5546\u94f6\u884c\uff08\u5c3e\u53f7 8812\uff09", "Summit Bank (ending in 8812)"]]],
  ["acc-3", [["\u73b0\u91d1\u8d26\u6237", "Cash on Hand"]]],
];

async function translateValues(db, table, column, translations) {
  for (const [oldValue, label] of Object.entries(translations)) {
    await db.run(`UPDATE ${table} SET ${column}=? WHERE ${column}=?`, [label, oldValue]);
  }
}

async function translateSamples(db, table, samples) {
  for (const [id, fields] of samples) {
    for (const [column, oldValue, label] of fields) {
      await db.run(`UPDATE ${table} SET ${column}=? WHERE id=? AND ${column}=?`, [label, id, oldValue]);
    }
  }
}

export async function migrateEnglishData(db) {
  const [applied] = await db.query('SELECT id FROM app_migrations WHERE id=?', [migrationId]);
  if (applied) return;
  await db.transaction(async (tx) => {
    for (const [table, column, translations] of [
      ['fund_accounts', 'status', statuses], ['fund_accounts', 'type', accountTypes],
      ['counterparties', 'status', statuses], ['counterparties', 'role', roles],
      ['counterparties', 'type', contactTypes], ['counterparties', 'country', countries],
      ['counterparties', 'region', regions], ['counterparties', 'last', lastActivity],
      ['bills', 'category', billCategories], ['bills', 'payment_method', billMethods],
      ['transactions', 'payment_method', transactionMethods],
    ]) await translateValues(tx, table, column, translations);

    await translateSamples(tx, 'fund_accounts', accountNames);
    await translateSamples(tx, 'counterparties', contactText);
    await translateSamples(tx, 'bills', billText);

    for (const [accountId, labels] of sampleAccountLabels) {
      for (const [oldLabel, label] of labels) {
        await tx.run('UPDATE transactions SET account=? WHERE account_id=? AND account=?', [label, accountId, oldLabel]);
      }
    }

    const bills = await tx.query('SELECT id, tags_json FROM bills WHERE tags_json IS NOT NULL');
    for (const bill of bills) {
      let values;
      try { values = JSON.parse(bill.tags_json); } catch { continue; }
      if (!Array.isArray(values) || !values.some((tag) => Object.hasOwn(tags, tag))) continue;
      const translated = values.map((tag) => Object.hasOwn(tags, tag) ? tags[tag] : tag);
      await tx.run('UPDATE bills SET tags_json=? WHERE id=?', [JSON.stringify(translated), bill.id]);
    }

    await tx.run('INSERT INTO app_migrations (id) VALUES (?)', [migrationId]);
  });
}
