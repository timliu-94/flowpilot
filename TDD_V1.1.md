# FlowPilot Technical Design

**Version:** 1.1  
**Related PRD:** 1.2  
**Planned cloud stack:** Android/Kotlin, Go, PostgreSQL

This document describes the planned cloud architecture. The [development guide](DEVELOPMENT.md) describes the current Vite, Capacitor and local SQLite implementation.

## 1. Goals and principles

Build a cloud-first system covering receivables, payables, transactions, direct income and expenses, accounts, transfers, reminders, attachments, multiple currencies and tenant isolation.

Active transactions are the source of truth for balances. A balance cache accelerates queries and can be rebuilt. Maintain the cache or mark it dirty in the transaction that changes funds, and reconcile it periodically. Critical operations are idempotent and auditable. The server performs final calculations, validation and authorization. Compute each currency independently.

## 2. Architecture

- **Android** uses Kotlin, Jetpack Compose, MVVM, Room, Retrofit and Coroutines/Flow.
- **Go API** provides REST, business services, authorization middleware and repositories.
- **PostgreSQL** persists authoritative records, transactions and balance caches.
- **Object storage** stores attachments.
- **Workers** synchronize reminders, recompute and reconcile balances and clean up temporary uploads.
- **Observability** uses structured logs, metrics, traces and alerts.

### 2.1 Suggested Go stack

| Area | Choice |
| --- | --- |
| Language | A pinned stable Go version |
| Routing | One of chi, Gin or Echo |
| PostgreSQL driver | pgx |
| SQL | sqlc or explicit repositories, with explicit SQL for complex transactions |
| Configuration | Environment variables and templates |
| Logging | slog or Zap |
| Validation | Server-side DTO validation and domain rules |
| Contract | OpenAPI 3.x |
| Migrations | golang-migrate or another versioned migration tool |
| Tests | testing, httptest and optional testcontainers |
| Observability | Prometheus and OpenTelemetry as appropriate |

Keep the domain independent of the HTTP framework.

### 2.2 Suggested Go layout

```text
cmd/
  api/
    main.go
  worker/
    main.go
internal/
  auth/
  tenant/
  bill/
  transaction/
  account/
  counterparty/
  reminder/
  attachment/
  dashboard/
  audit/
  platform/
    config/
    database/
    logger/
    middleware/
    idempotency/
    observability/
migrations/
api/
  openapi.yaml
```

## 3. Android client

Modules include Sign-in, Dashboard, Bills, Transactions, Contacts, Accounts, Reminders, Attachments and Profile/Settings.

Presentation uses Compose screens, components and ViewModels. The domain layer defines use cases, models and rule interfaces. The data layer contains repositories and DTO mappings. Room stores cache and schedule state, while Retrofit handles network calls, token refresh and error mapping.

Use cloud responses for authoritative record state and balances. Room supports reading and weak-network operation. Forms block duplicate submissions and supply idempotency keys for create requests. Distinguish an unsent request, an explicit rejection and an unknown outcome after network failure.

## 4. Domain model

```text
BillDirection:
  RECEIVABLE
  PAYABLE

TransactionDirection:
  INCOME
  EXPENSE

TransactionType:
  BILL_RECEIPT
  BILL_PAYMENT
  DIRECT_INCOME
  DIRECT_EXPENSE

BillStatus:
  PENDING
  PARTIAL
  OVERDUE
  SETTLED
  OVERPAID
  CANCELLED

TransactionStatus:
  ACTIVE
  VOIDED

AccountType:
  BANK
  CASH
```

Transfers are an atomic debit and credit in the separate `account_transfer` workflow. Exclude them from operating income and expenses.

A tenant has many members, contacts and bills. A bill has many transactions and reminders. An account has many transactions. A bill or transaction can have many attachments through explicit foreign keys or an association table. A transfer links two accounts. Each transaction can link to one bill, and every linked resource belongs to the same tenant.

## 5. Database design

Use UUIDs for keys, `NUMERIC(20,6)` and decimal arithmetic for amounts, `TIMESTAMPTZ` for timestamps, `DATE` for due dates and ISO 4217 `CHAR(3)` for currencies. Serialize monetary amounts as decimal strings in JSON. Include `tenant_id` in tenant-owned tables and enforce suitable foreign keys, unique constraints and checks.

### 5.1 Core tables

#### tenant

`id UUID PK, name, owner_user_id, status, created_at`

#### app_user

`id UUID PK, phone, password_hash nullable, nickname, status, created_at`

#### tenant_member

`id UUID PK, tenant_id FK, user_id FK, role, status, created_at`

#### counterparty

`id UUID PK, tenant_id FK, name, type, company_name, contact_name, phone, email, address, remark, status, created_at, updated_at`

#### business_bill

`id UUID PK, tenant_id FK, bill_no, direction, counterparty_id FK, subject, target_amount NUMERIC(20,6), currency CHAR(3), due_date DATE nullable, category_id nullable, remark, status, created_by, updated_by, created_at, updated_at, cancelled_at nullable`

#### money_transaction

`id UUID PK, tenant_id FK, transaction_no, bill_id nullable, counterparty_id nullable, account_id FK, direction, transaction_type, amount NUMERIC(20,6), currency CHAR(3), occurred_at TIMESTAMPTZ, payment_method, reference_no, category_id nullable, remark, status, void_reason nullable, created_by, updated_by, created_at, updated_at, voided_at nullable`

#### fund_account

`id UUID PK, tenant_id FK, name, account_type, currency, opening_balance NUMERIC(20,6), status, created_at, updated_at`

#### account_balance_cache

`account_id UUID PK/FK, tenant_id UUID, currency CHAR(3), cached_balance NUMERIC(20,6), source_version BIGINT, calculated_at TIMESTAMPTZ, dirty BOOLEAN, last_reconciled_at TIMESTAMPTZ`

#### account_transfer

`id UUID PK, tenant_id FK, from_account_id FK, to_account_id FK, amount NUMERIC(20,6), currency CHAR(3), transfer_at TIMESTAMPTZ, status, idempotency_key, created_by, created_at`

#### reminder_task

`id UUID PK, tenant_id FK, bill_id FK, remind_at TIMESTAMPTZ, reminder_type, status, created_at, updated_at`

#### attachment

`id UUID PK, tenant_id FK, bill_id nullable, transaction_id nullable, file_name, file_type, file_size, storage_key, uploaded_by, created_at, status`

#### audit_log

`id UUID PK, tenant_id FK, actor_user_id, action, resource_type, resource_id, request_id, before_summary JSONB nullable, after_summary JSONB nullable, created_at`

#### Categories and tags

Scope `category`, `tag`, `bill_tag` and `transaction_tag` by tenant.

- Protect unique identifiers used for authentication, such as phone numbers. Enforce unique membership on `(tenant_id, user_id)`.
- Keep bill numbers unique per tenant and require a positive `target_amount`.
- Require positive transaction amounts. Receipts link to receivables and use `INCOME`. Payments link to payables and use `EXPENSE`. Direct income and expenses stay unlinked. Linked bills and transactions share a tenant and currency. Retain voided records. Enforce cross-table rules in the transaction service.
- Derive balance caches from opening balances and active transactions.
- Transfers require two different accounts with the same currency and a positive amount. Commit both movements with the transfer record.
- Give reminders a unique business key so the same rule on a bill cannot create duplicate jobs.
- Each attachment links to at least one bill or transaction. Check tenant ownership on the server.
- Exclude passwords, codes, full tokens and unnecessary sensitive content from audit logs.

### 5.2 Indexes

-   `business_bill(tenant_id, direction, status)`
-   `business_bill(tenant_id, due_date)`
-   `business_bill(tenant_id, counterparty_id)`
-   `money_transaction(tenant_id, occurred_at)`
-   `money_transaction(tenant_id, account_id, occurred_at)`
-   `money_transaction(bill_id, status)`
-   `reminder_task(tenant_id, remind_at, status)`
-   `counterparty(tenant_id, name)`
-   `audit_log(tenant_id, created_at)`

Tune indexes using query plans and `EXPLAIN ANALYZE`.

## 6. Balance calculation and reconciliation

### 6.1 Source of truth

Use opening balances, active flows, confirmed account adjustments and the confirmed debit and credit of transfers. Exclude voided transactions.

`Balance = opening balance + sum(active inflows) - sum(active outflows) + sum(confirmed net adjustments)`

Transfers affect both accounts in equal amounts in the same currency.

### 6.2 Updating the cache

For a transaction creation, void, reversal or transfer, begin a database transaction, validate tenant, accounts, currencies and direction, write business records, update the cache with atomic SQL or mark it dirty, advance `source_version`, write audit data and commit.

A synchronous cache failure rolls back the transaction. An asynchronous strategy writes a durable and retryable outbox event in the same transaction as the business write.

### 6.3 Reading balances

Account details read `account_balance_cache` and may return `balance`, `currency`, `calculated_at`, `source_version` and `is_reconciling` or `is_stale`. Trigger recomputation or display an explicit pending state when the cache is dirty or missing.

### 6.4 Scheduled reconciliation

1. Read accounts and currencies in batches.
2. Reconstruct balances from a consistent snapshot of opening amounts and active flows.
3. Compare with the cache. If equal, update `last_reconciled_at` and clear the dirty flag.
4. Log discrepancies with request or job ID, account, prior amount, recomputed amount and relevant cause.
5. Repair the cache under a lock or version check. Verify the repaired value and alert on persistent differences.

Support scheduled full or batched runs, administrator-only reconciliation for one account and incremental maintenance. Use account row or advisory locks to serialize reconciliation for an account. Recheck `source_version` before writing and retry when it has changed. Transfers lock account IDs in a stable order.

### 6.5 Discrepancy records

Record account ID, tenant ID, currency, cached and recomputed balances, difference, source version, job ID, detection and resolution times, and repair result. Correct source transaction errors through controlled voids or reversals.

## 7. Bill amounts and states

Receivables sum linked active `INCOME` transactions. Payables sum linked active `EXPENSE` transactions. Status precedence is `CANCELLED → OVERPAID → SETTLED → OVERDUE → PARTIAL → PENDING`. Overdue status requires a due date.

When writing a linked transaction, lock the bill or apply equivalent serialization, recompute the remaining amount within the lock, validate, write the movement and update the account cache before commit.

## 8. REST API

Use the `/api/v1` prefix and describe payloads, responses, errors and authorization in OpenAPI 3.x. Use decimal strings for amounts, for example `"1234.50"`.

```json
{
  "code": "OK",
  "message": "success",
  "data": {},
  "request_id": "uuid"
}
```

| Area | Endpoints |
| --- | --- |
| Authentication | `POST /auth/send-code`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /users/me` |
| Bills | `GET /bills`, `POST /bills`, `GET /bills/{id}`, `PUT /bills/{id}`, `POST /bills/{id}/cancel`, `GET /bills/{id}/transactions`, `GET /bills/{id}/reminders` |
| Transactions | `GET /transactions`, `POST /transactions`, `GET /transactions/{id}`, `POST /transactions/{id}/void` |
| Contacts | `GET /counterparties`, `POST /counterparties`, `GET /counterparties/{id}`, `PUT /counterparties/{id}`, `GET /counterparties/{id}/summary`, `POST /counterparties/{id}/disable` |
| Accounts | `GET /accounts`, `POST /accounts`, `GET /accounts/{id}`, `GET /accounts/{id}/balance`, `GET /accounts/{id}/transactions`, `POST /accounts/transfers`, `POST /accounts/{id}/reconcile` |
| Reminders | `GET /reminders`, `POST /reminders`, `PUT /reminders/{id}`, `POST /reminders/{id}/cancel`, `GET /reminders/calendar`, `GET /reminders/upcoming` |
| Dashboard | `GET /dashboard/summary`, `GET /dashboard/trend`, `GET /dashboard/category-distribution`, `GET /dashboard/receivables-payables`, `GET /dashboard/account-balances` |
| Attachments | `POST /attachments/upload-url`, `POST /attachments/complete`, `GET /attachments/{id}/download-url`, `DELETE /attachments/{id}` |

Create requests use `Idempotency-Key`. Confirmed transactions are voided through an auditable operation. Reconciliation requires administrator permission. Account balance reads include cache metadata. Upcoming reminders cover seven days. Dashboard endpoints return separate currency totals and share filter semantics. Check tenant and linked-resource permissions before issuing short-lived signed attachment URLs.

## 9. Transaction flows

### 9.1 Record a receipt or payment

1. Authenticate and resolve the tenant.
2. Validate the bill, account and currency and lock the bill.
3. Recompute active totals, remaining amount and applicable amount or direction limits.
4. Insert the movement. Update the balance cache and advance `source_version` in the same transaction.
5. Update or invalidate bill totals, recalculate status, adjust reminders, audit and commit.

### 9.2 Void a transaction

Lock the transaction and related bill or account. Require `ACTIVE` state, change it to `VOIDED`, record the reason and actor, update or dirty the account cache, recalculate bill totals and status, update reminders, audit and commit.

### 9.3 Transfer between accounts

Require two different accounts from the same tenant and currency and an amount greater than zero. Acquire account locks in stable ID order and validate the source balance policy. Write the transfer and both movements, update both caches, audit and commit. Roll back the full transfer if any step fails.

## 10. Reminders and Android notifications

Store rules and state in the cloud. Android fetches pending reminders and schedules them locally. Settlement, cancellation and due-date edits update server reminders and cancel or rebuild local jobs on sync. Restore jobs after restart, upgrade or sign-in. Handle notification runtime permission on Android 13 and later and applicable exact-alarm restrictions. The in-app list and bill status remain driven by business data even if a notification fails.

## 11. Security and tenant isolation

Resolve the user from the authenticated context and the tenant from verified membership. Scope each business query by tenant. Consider PostgreSQL row-level security for defense in depth. Validate attachment permissions for the tenant, reference and user. Keep credentials and sensitive fields out of logs, use least-privilege database credentials and audit important changes.

## 12. Backup, operations and observability

Back up PostgreSQL and consider WAL archiving/PITR according to recovery goals. Back up or version attachment objects separately. Practice restoration and verify RPO and RTO in the deployment environment.

Monitor API throughput, error rates and P95/P99 latency, connection pools, slow queries, lock waits, write failures and idempotency conflicts, dirty cache counts, reconciliation success/duration/differences, reminder sync, attachment uploads, login failures and permission denials.

Alert on recurring discrepancies, repeated reconciliation failure, dirty states past the threshold, stale source versions and incomplete transfer pairs.

## 13. Deliverables

Android and Go source, the OpenAPI contract, PostgreSQL schema and migrations, an ER diagram, balance cache and worker, automated tests, deployment templates, observability documentation, backup and recovery procedures, Android packages and release notes.

## 14. Completion criteria

Deploy and monitor the Go API. Enforce tenant checks on business endpoints and use exact monetary calculations. Preserve transactional consistency, rebuild and reconcile balance caches, prevent duplicate or excessive payments under concurrency, record paired transfers outside operating totals, group currency reporting, protect attachment access and demonstrate successful restoration.
