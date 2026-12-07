# FlowPilot Development and Build Guide

FlowPilot is a Vite app with a local SQLite data layer and a Capacitor Android package.

## Stack

- Vite builds the vanilla JavaScript app.
- Tailwind and Font Awesome are bundled locally.
- Android uses native SQLite through `@capacitor-community/sqlite`. Browsers run the same SQL through jeep-sqlite and sql.js (WASM).
- Capacitor provides the Android shell.

## Source layout

```text
index.html                 App shell assembled with build-time HTML includes
src/
  main.js                  JavaScript and stylesheet entry point
  app.js                   Page navigation and business UI
  transactions.js          Transaction forms, filters, list and detail view
  styles/app.css           Tailwind, Font Awesome and app styles
  pages/*.html             Page templates
  partials/*.html          Shared navigation and dialogs
  data/
    repo.js                App data access
    schema.js              Table definitions
    seed.js                English sample records
    english-migration.js   Translates values written by earlier releases
    adapters/capacitor.js  Native and browser SQLite adapter
scripts/data-layer.test.mjs  SQLite regression tests
public/assets/sql-wasm.wasm  Browser SQLite runtime
capacitor.config.json
android/                   Capacitor Android project
```

## Browser development

```bash
npm install
npm run dev
```

Open http://localhost:5173. The browser stores data in IndexedDB, with no backend service required. English sample records are included for first launch.

## Data-layer tests

```bash
npm run test:data
```

The tests use SQLite to check balances, dashboard aggregation, soft deletion, transaction rollback, the outbox and migration from earlier releases.

`data/flowpilot.sqlite3` is the separate demo database used by the historical data generator. To extend a copy of that fixture, run `python3 scripts/mock_dashboard_data.py --db /path/to/demo.sqlite3 --count 60 --seed 42`.

## Build for Android

Install the Android SDK and use JDK 17. Android Studio includes a JDK. Alternatively, set `JAVA_HOME` to a JDK 17 installation.

```bash
npm run build
npx cap copy android
npx cap open android
```

In Android Studio, sync Gradle and run the app. To build from the command line:

```bash
cd android
./gradlew assembleDebug
```

The APK is under `app/build/outputs/apk/debug/`. Rebuild and copy the web assets after changing the frontend.

## Local data and future cloud migration

- Local records carry an owner identifier, update timestamps and soft-deletion markers. The current owner is `local`.
- The outbox records changes for possible future synchronization. The local app has no outbox consumer.
- A future HTTP adapter can sit behind the repository API. The server design covers tenant authorization, idempotency and balance reconciliation.
- Schema migrations retain existing records. The English migration translates application-defined options and recognized demo fields. Names, notes and other business text entered by users are retained.
- A transaction can include an account, bill, currency, time, bank, payment method, payer, payee, reference and notes. The Bills → Transactions view provides detail, combined filters and separate currency totals. Missing historical fields display “Not recorded.”
- jeep-sqlite 2.8.0 uses sql.js 1.11.0. The postinstall task copies the matching WASM file.
- Dashboard display amounts use major currency units. SQLite transaction amounts use integer minor units.
- Inter is loaded from Google Fonts. System fonts provide the offline fallback.
