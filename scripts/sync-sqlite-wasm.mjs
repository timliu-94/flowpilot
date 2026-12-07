// jeep-sqlite 2.8.0 bundles sql.js 1.11.0 JavaScript; its WASM must match.
import { copyFileSync } from 'node:fs';
copyFileSync(new URL('../node_modules/sql.js/dist/sql-wasm.wasm', import.meta.url), new URL('../public/assets/sql-wasm.wasm', import.meta.url));
