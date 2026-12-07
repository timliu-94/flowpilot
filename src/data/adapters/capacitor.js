// Capacitor SQLite adapter — native (Android/iOS) and web (jeep-sqlite + sql.js
// wasm). Exposes the minimal adapter contract repo.js expects: exec/query/run.
// On web, writes are flushed to the IndexedDB-backed store after each mutation
// so data survives reloads.
import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';

const DB_NAME = 'flowpilot';
const DB_VERSION = 1;

async function bootstrapWeb() {
  // Define the <jeep-sqlite> web component and mount it; it loads the sql.js
  // wasm (served from /assets/sql-wasm.wasm, copied into public/assets).
  const { defineCustomElements } = await import('jeep-sqlite/loader');
  defineCustomElements(window);
  if (!document.querySelector('jeep-sqlite')) {
    const el = document.createElement('jeep-sqlite');
    document.body.appendChild(el);
  }
  await customElements.whenDefined('jeep-sqlite');
}

export async function createCapacitorAdapter(databaseName = DB_NAME) {
  const platform = Capacitor.getPlatform();
  const sqlite = new SQLiteConnection(CapacitorSQLite);

  if (platform === 'web') {
    await bootstrapWeb();
    await sqlite.initWebStore();
  }

  // Reuse an existing connection if one is already open (hot reload safety).
  const consistency = (await sqlite.checkConnectionsConsistency().catch(() => ({ result: false }))).result;
  const existing = (await sqlite.isConnection(databaseName, false)).result;
  const db = consistency && existing
    ? await sqlite.retrieveConnection(databaseName, false)
    : await sqlite.createConnection(databaseName, false, 'no-encryption', DB_VERSION, false);
  await db.open();

  const flush = async () => { if (platform === 'web') await sqlite.saveToStore(databaseName); };

  // A transaction owns the connection until it commits or rolls back. Web
  // snapshots are saved only after the complete mutation is committed.
  let pending = Promise.resolve();
  const enqueue = (work) => {
    const result = pending.then(work);
    pending = result.catch(() => {});
    return result;
  };
  const connection = {
    async query(sql, params = []) {
      const result = await db.query(sql, params);
      return result.values || [];
    },
    async run(sql, params = []) { await db.run(sql, params, false); },
  };

  return {
    exec: (sql) => enqueue(async () => { await db.execute(sql); await flush(); }),
    query: (sql, params) => enqueue(() => connection.query(sql, params)),
    run: (sql, params) => enqueue(async () => { await connection.run(sql, params); await flush(); }),
    transaction: (work) => enqueue(async () => {
      await db.beginTransaction();
      let result;
      try {
        result = await work(connection);
        await db.commitTransaction();
      } catch (error) {
        if ((await db.isTransactionActive()).result) await db.rollbackTransaction();
        throw error;
      }
      await flush();
      return result;
    }),
  };
}
