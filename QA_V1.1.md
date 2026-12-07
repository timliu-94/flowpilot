# FlowPilot Technical Test Specification

**Version:** 1.1  
**Related documents:** [Product Requirements v1.2](PRD_V1.2.md) and [Technical Design v1.1](TDD_V1.1.md)

This specification covers software testing for the planned cloud architecture, including correctness, APIs, storage, transaction consistency, reconciliation, concurrency, security, performance, compatibility and recovery. It defines technical testing only. The [development guide](DEVELOPMENT.md) describes how to test the current local app.

## 1. Goals and scope

Validate financial calculations, active transactions as the source of truth, incremental cache updates, scheduled reconciliation, consistency under retries or failures, tenant isolation, attachment authorization and stable operation of the Go API, PostgreSQL, Android and workers.

Cover sign-in and tokens, receivables, payables, transactions, contacts, bank and cash accounts, transfers, multiple currencies, the dashboard, reminder jobs and Android notifications, attachments, cache alerts, migration, backup and recovery, compatibility and abnormal conditions.

## 2. Environment and tools

Use a separate environment with synthetic data, a Go API, a PostgreSQL database, a test object bucket, Android devices and emulators, controllable clock/time zone/network, and independent worker start/stop/trigger controls.

| Area | Tools |
| --- | --- |
| Go tests and coverage | `go test`, `go test -cover` |
| HTTP and API contracts | Postman, Bruno or curl, plus an OpenAPI validator |
| Database | psql and versioned migrations |
| Concurrency and load | k6 or vegeta |
| Android UI and unit tests | Espresso or Compose UI Test, JUnit |
| Static checks | go vet and golangci-lint |
| Security | Dependency scanning and static analysis |
| Network disruption | Emulator controls or test proxy |
| Observability | Prometheus, logs and traces |

Equivalent tools are acceptable if the results are reproducible.

## 3. Test data

Use `TENANT_A`, `TENANT_B`, and their respective owners `USER_A` and `USER_B`. Fix the test date and time zone and submit monetary values as decimal strings.

| Account | Currency | Opening balance |
| --- | --- | ---: |
| A–Harbor Bank | CNY | 20,000.00 |
| A–Summit Bank | CNY | 10,000.00 |
| A–Cash on Hand | CNY | 5,000.00 |
| A–US Dollar Account | USD | 1,000.00 |

| Bill | Direction | Bill amount | Currency |
| --- | --- | ---: | --- |
| AR-001 | Receivable | 10,000.00 | CNY |
| AR-002 | Receivable | 5,000.00 | CNY |
| AP-001 | Payable | 8,000.00 | CNY |
| AP-002 | Payable | 3,000.00 | CNY |
| AR-003 | Receivable | 1,000.00 | USD |

## 4. Unit tests

- **Amounts:** Count only active linked income for receivables and active linked expenses for payables. Exclude voids. Verify remaining amounts, explicit overpayments, currency precision and a defined “Not applicable” rate when the denominator is zero. Use decimal or integer arithmetic for money.
- **Status:** Cover `PENDING`, `PARTIAL`, `OVERDUE`, `SETTLED`, `OVERPAID` and `CANCELLED`. Settlement takes precedence over overdue status, overdue requires a due date, canceled bills leave normal reminder queues and voids trigger recomputation.
- **Balances:** Verify opening amount plus active inflows, minus active outflows, plus confirmed adjustments. Include incoming and outgoing transfers, voids, zero and negative balance boundaries under the account policy, currency separation and precision after many entries.
- **State and idempotency:** Identical key and body return the same result. Reusing a key with a different body conflicts. Reject repeated voids and normal transactions on canceled bills. Return explicit errors for invalid state changes.

## 5. API tests

| ID | Scenario | Expected |
| --- | --- | --- |
| API-AUTH-01 | Valid code | Valid session |
| API-AUTH-02 | Incorrect code | Authentication error |
| API-AUTH-03 | Expired code | Sign-in rejected |
| API-AUTH-04 | Expired access token | Refresh or request sign-in per policy |
| API-AUTH-05 | Revoked token | Request rejected |
| API-AUTH-06 | Reuse a token after logout | Apply revocation policy |
| API-BILL-01 | Create valid receivable | Created |
| API-BILL-02 | Create valid payable | Created |
| API-BILL-03 | Zero or negative amount | Validation error |
| API-BILL-04 | Other tenant's bill | Denied or hidden under the enumeration policy |
| API-BILL-05 | Edit a canceled bill | Rejected under state rules |
| API-BILL-06 | Cancel a bill with linked movements | Apply cancellation rules and retain transactions |
| API-BILL-07 | Lower amount beneath received or paid total | Reject or require an explicit overpayment flow |
| API-TX-01 | Income linked to a receivable | Accepted |
| API-TX-02 | Expense linked to a payable | Accepted |
| API-TX-03 | Expense linked to a receivable | Rejected |
| API-TX-04 | Income linked to a payable | Rejected |
| API-TX-05 | Currency differs from linked bill | Rejected |
| API-TX-06 | External tenant account | Rejected |
| API-TX-07 | Duplicate idempotency key | Single posting |
| API-TX-08 | Void active transaction | Update status and derived data |
| API-TX-09 | Void again | No further balance change |
| API-TX-10 | Hard delete confirmed transaction | Unavailable or denied |

For accounts, validate currency and opening balance at creation. Balance responses include amount, currency, calculation time, source version and cache state. Deactivated accounts reject ordinary new transactions. Transfers require two different accounts in one tenant and currency, remain single-entry under retry and leave both accounts unchanged on failure. Force reconciliation is administrator-only.

## 6. Balance cache and reconciliation

1. **Incremental updates.** Start with opening and cached amounts of CNY 10,000.00 and no movements. Add income of 3,000.00, record expense of 2,000.00, then void it. Expect 13,000.00, 11,000.00 and 13,000.00. Verify `source_version` progression and retain the voided record.
2. **Damaged cache.** Seed active and voided transactions, change the test cache to an incorrect number, trigger the worker and read balance plus logs. Rebuild from valid transactions and opening amounts. Log old and new values, difference, account, job ID and repair time. Preserve the source rows. A second run is stable.
3. **Idempotent reconciliation.** Two runs produce the same balance, no movement or adjustment and no change in income or expenses. With no discrepancy, a rerun may update reconciliation metadata.
4. **Concurrent write.** Commit a transaction while reconciliation reads. Use snapshots, locking or version checks to prevent a stale cache write. Retry or recompute to reach the correct balance with one posted transaction.
5. **Recovery.** Start a duplicate job, kill the worker after computing and before writing, interrupt database availability and queue multiple jobs for the same account. Confirm retry, mutual exclusion or versioning, eventual correctness and visible failure and latency metrics.
6. **Transfers.** Move CNY 1,500.00 from bank balance 10,000.00 to cash balance 2,000.00. Expect 8,500.00 and 3,500.00, combined 12,000.00, unchanged operating totals and agreement with reconciliation.
7. **Alerts.** Inject a balance mismatch, persistent dirty state, stale version and an incomplete pair in test. Verify searchable logs and relevant alerts with account, currency, job ID and difference. Confirm alert recovery after repair and integrity of source rows.

## 7. Transactions, concurrency and idempotency

- **Concurrent receipts:** Against an outstanding receivable of 5,000.00, submit two receipts of 4,000.00. At most one succeeds. Check limits, the account delta and the absence of partial rows.
- **Concurrent payments:** Repeat against a payable of 5,000.00 with the same limits.
- **Retries:** Reuse the same `Idempotency-Key` for the same payload. Expect one movement, one cache and settlement change and an identifiable original response. A changed payload conflicts without posting.
- **Rollback:** Inject a cache failure after transaction insertion, an incoming transfer leg failure after the header, and an audit failure. Verify the documented audit strategy, full rollback where applicable and durable retryable outbox events for asynchronous work.
- **Deadlock handling:** Attempt opposite transfers between the same account pair. Confirm fixed lock ordering, bounded safe retry on database deadlock and a single result per transfer.

## 8. Dashboard consistency

- Seed active receipt 3,000, active payment 2,000, direct income 1,000, direct expense 500, voided income 800 and transfer 2,000, all in CNY. Expect income 4,000, expenses 2,500 and net 1,500.
- AR-001 is 10,000 CNY with active receipts of 3,000 and voided receipts of 1,000. Expect 3,000 received, 7,000 remaining and 30% completion.
- Seed income of 10,000 CNY and 1,000 USD. Expect two currency-specific totals, each identified by currency.
- Check consistent date, category, contact, account and currency filters across KPIs, trends, breakdowns and details. Verify boundary dates, time zones, void exclusion and unchanged grand totals across pages.

## 9. Reminders and Android

On the server, verify multiple reminders per bill, recalculation on due-date change, cancellation of pending jobs for settled and canceled bills, de-duplication and seven-day time-zone boundaries.

Test granted and denied notification permission, Android 13 and later, exact-alarm restrictions, reboot, force-stop and restart, upgrade, sign-in on another device, time-zone changes and deep links from notifications to bills. Expect recovery from cloud state, in-app reminders with notifications disabled, duplicate suppression and unchanged bill state on delivery failure.

## 10. Attachments

Verify valid image and PDF uploads, size limits and file-type validation, expiration of signed URLs, isolation between tenants, correct entity linkage, clear interrupted-upload and retry states, policy-based metadata and object cleanup, and independence from transaction amounts and balances.

## 11. Security and tenant isolation

Verify users have access only to their tenant's bills, transactions, accounts, contacts, reminders and attachments. Reject inconsistent tenant and resource identifiers and unauthorized admin calls according to the authenticated context and membership. Verify defenses for unsafe input, unauthorized access, token exposure, verification-code rate limits, upload validation, signed-link expiry, sensitive logging, dependency vulnerabilities and HTTPS configuration in the approved test environment.

## 12. Migration, backup and recovery

Test a complete migration on an empty database, upgrade from the prior version, recovery from an interrupted migration, indexes, constraints, history and rollback strategy. Restore PostgreSQL and attachment objects, check references, rerun reconciliation, compare bills, transactions and balances, and verify sign-in, reads and writes. The rebuilt balances must match the restored cache.

## 13. Performance and stability

| Metric | Initial target |
| --- | --- |
| Android cold start | ≤ 3 seconds |
| Cached dashboard | ≤ 1 second |
| Routine list interaction | ≤ 500 ms |
| Routine API P95 | ≤ 1 second |
| Dashboard API P95 | ≤ 2 seconds |
| Error rate | Stable during steady-state load |
| Reconciliation | Batched work without prolonged table locks |
| Concurrent writes | No duplicates, overpayments or partial commits |

Measure on agreed hardware and networks. A suggested dataset is 1,000 bills, 10,000 transactions, 1,000 contacts and 1,000 reminders with concurrent tenant traffic. Exercise list filters and pagination, dashboard, balances, concurrent receipts/payments, transfers, full and batched reconciliation and uploads. Track memory, CPU, pools, locks, slow queries, worker backlog and differences.

## 14. Defect severity

| Level | Definition | Example |
| --- | --- | --- |
| P0 Critical | Data loss, severe monetary error or cross-tenant exposure | Irrecoverable account balance corruption |
| P1 High | Core workflow blocked, duplicate posting or inconsistent concurrent updates | A transaction counted twice |
| P2 Medium | Localized or noncore defect | One filter renders incorrectly |
| P3 Low | Copy, styling or minor interaction issue | Uneven icon spacing |

Monetary calculations, transactions, balances, tenant boundaries, idempotency and atomicity issues are at least P1. Treat major data damage or disclosure as P0.

## 15. Automation and CI

Per commit, run Go unit and static checks, migration tests, key API integration tests, monetary and status calculations, and transaction and idempotency tests. Schedule full API regression, reconciliation, tenant security, Android UI and baseline performance. Release candidates add full core regression, device compatibility, restoration, security scans and critical performance tests.

## 16. Report template

Record build and version, server revision or image, Android version, migration version, environment and devices, total/passed/failed/blocked cases, defects by severity, reconciliation results, concurrency and idempotency, security and tenant isolation, performance, known issues and untested risks.

## 17. Acceptance criteria

Core workflows and calculations pass. Balances follow active transactions and reconcile correctly under concurrent writes. Concurrent receipts and payments avoid duplicates and excess. Transfers stay paired and separate from operating totals. Currencies remain separate. Tenant and attachment access, migration, backup and recovery pass. No open P0 or P1 defects remain, and measurements meet the agreed baseline.
