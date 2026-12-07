# FlowPilot Product Requirements

**Version:** 1.2  
**Platform:** Android  
**Audience:** Sole proprietors and small businesses tracking receivables, payables, transactions and cash flow  
**Related documents:** [Technical Design v1.1](TDD_V1.1.md) and [Technical QA v1.1](QA_V1.1.md)

## 1. Product overview

### 1.1 Positioning

FlowPilot helps small businesses record what they are owed, what they owe and the money that actually moves. It keeps customer, vendor, bank and cash account records together. Reminders and cash flow analysis reduce missed collections and payments.

The core workflow is **contact → receivable or payable → transaction → account → reminders and analysis**. The app focuses on business commitments and payments. Direct income and expenses may stand alone as transactions.

### 1.2 Goals

- Manage receivables and payables together.
- Record multiple receipts or payments against one bill.
- Record direct income and expenses.
- Calculate received, paid and remaining amounts and completion progress.
- Maintain separate bank and cash accounts.
- Track and report each currency separately.
- Maintain records for customers, vendors and other contacts.
- Support multiple reminders, a seven-day view and overdue tracking.
- Plan for cloud accounts, multiple devices and eventual team collaboration.

### 1.3 Principles

1. Bills represent commitments. Transactions represent actual movement of money.
2. Only active transactions contribute to income, expenses, settlement and balances.
3. Account balances can be traced to active transactions. Caches support faster reads.
4. Currencies are reported separately unless amounts are explicitly converted.
5. Confirmed transactions retain audit history through voids or reversals.
6. The cloud design stores authoritative records on the server and keeps a client cache for speed and reminders.
7. Version 1.0 targets single-owner use. The model accommodates tenants, members and roles.

## 2. Users and scenarios

### 2.1 Users

Sole proprietors, shop owners, small-business operators, studio and project leads, and freelancers tracking customer collections and vendor payments.

### 2.2 Scenarios

- Collect a CNY 10,000 project fee in three installments.
- Pay a vendor across several payments.
- Record an office supplies expense with no bill.
- Review a customer's outstanding balance and receipt history.
- Check a bank account balance and its movements.
- Set reminders for three days before the due date and on the due date.
- Analyze income and expenses by month, customer, tag or category.

## 3. Information architecture

The planned four primary areas are Home for the overview, indicators, charts and tasks, Bills for receivables, payables and related transactions and directories, Reminders for the week, month and overdue views, and Profile for the account, categories, tags, currencies, notifications, exports and settings.

## 4. Core domain and rules

### 4.1 Core records

A bill records the amount, contact, description and due date. A transaction records actual income or expense. An account identifies where funds are held, such as a bank or cash account.

### 4.2 Receivables and payables

Both use the bill entity and the direction `RECEIVABLE` or `PAYABLE`.

| Field | Meaning |
| --- | --- |
| Bill number | System generated and unique within the tenant |
| Direction | Receivable or payable |
| Contact | Customer, vendor or other contact |
| Description | For example, project fee, purchase or rent |
| Bill amount | Agreed receivable or payable amount |
| Currency | ISO 4217 code such as CNY or USD |
| Due date | Optional expected receipt or payment date |
| Category | Used in reporting |
| Tags | User-defined, multiple selections |
| Notes | Additional details |
| Status | Computed from business data on the server |
| Created and updated | Recorded automatically |

### 4.3 Transactions

Types are `BILL_RECEIPT`, `BILL_PAYMENT`, `DIRECT_INCOME` and `DIRECT_EXPENSE`. Transfers have a separate workflow and are excluded from operating income and expenses.

Fields include the transaction number, direction, type, occurrence time, amount, currency, optional bill and contact, account, payment method, reference, category, tags, notes, attachments, status, creator and creation time.

- Each transaction can link to at most one bill. A receivable requires income and a payable requires an expense.
- A linked transaction and bill share a currency. Direct income and expenses can be unlinked.
- Every balance-affecting transaction identifies an account.
- Reject amounts greater than the remaining bill balance by default. Any future exception requires explicit confirmation and an overpayment status.

### 4.4 Calculations

Let `T` be the bill amount and `P` the sum of its active linked transactions. For receivables, `P` is received income. For payables, it is paid expense. Remaining is `T - P` and completion is `P / T × 100%`. Display “Not applicable” when the denominator is zero or `T <= 0`. Reject excess payments or apply a documented overpayment rule without silently clamping the remaining amount.

### 4.5 Bill status

| Status | Rule |
| --- | --- |
| `PENDING` | No active payment or receipt, and not overdue |
| `PARTIAL` | Partly settled and not overdue |
| `OVERDUE` | Unsettled and past the due date |
| `SETTLED` | Active payments or receipts equal the bill amount |
| `OVERPAID` | Active payments or receipts exceed the bill amount |
| `CANCELLED` | Canceled |

Evaluate in this order: canceled, overpaid, settled, overdue, partial, pending.

### 4.6 Voiding transactions

Void confirmed transactions and record the reason, actor and time. Exclude a voided transaction from income, expenses, bill settlement and account balances. Recompute affected bill status, reminders and balance caches and keep an audit record.

### 4.7 Account balances

`Balance = opening balance + active inflows - active outflows + confirmed adjustments`

- Update the cache or mark it dirty in the transaction that records, voids or reverses a payment.
- Reconcile the cache periodically against active transactions. Log and repair differences while preserving the underlying transactions.
- Support reconciliation by account, currency and date range. Return the calculation time or cache version for troubleshooting.
- Transfers create an equal debit and credit in the same currency. Total funds stay constant and operating income and expenses are unaffected.

### 4.8 Multiple currencies

Each bill, transaction and account has an explicit currency. Linked transactions use the bill currency. Dashboards, balances and reports group currencies separately. Version 1.0 has no automatic conversion.

## 5. Features

### 5.1 Dashboard

Date ranges include today, the last seven days, this month, last month, this quarter and custom dates.

Metrics include actual and net income and expenses, transaction counts by direction, outstanding balances and counts, overdue balances, bill settlement and completion rates, and bank and cash balances by currency.

Use active transactions and their occurrence dates for income and expenses. Exclude transfers. Calculate outstanding amounts from valid bills and active transactions and exclude canceled bills from the task list. Report by currency.

Charts show category distribution by amount or count, daily/weekly/monthly income, expense and net trends, outstanding amounts by due date, and balances by account and currency. The date, direction, contact, category, tag, account, status and currency filters apply consistently to KPIs, charts and details.

### 5.2 Bills

Switch between receivables and payables, search by keyword, filter by status and sort by date or amount. List cards show the contact, description, bill amount, received or paid amount, remaining amount, due date, status and progress.

Create and edit the direction, contact, description, amount, currency, due date, category, tags, expected payment method, notes, attachments and reminders. Details include linked transactions and change history.

Use **Record receipt** or **Record payment** from the corresponding detail page. Bills with linked transactions cannot be hard-deleted, and settled bills are protected by default. Cancellation records a reason and handles pending reminders. An edited amount must cover existing active payments.

### 5.3 Transactions

Support bill receipts, bill payments, direct income and direct expenses. Capture type, optional linked bill, contact, occurrence time, amount, currency, account, payment method, category, tags, reference, notes and attachments.

Filter by date, amount, contact, account, category, currency and bill. Voiding requires confirmation and a reason. Corrections to confirmed records use a controlled edit or void-and-reenter flow with an audit trail.

### 5.4 Contacts

A contact may be a customer, vendor, individual or other contact. A business may be both a customer and a vendor. Fields include name, type, company, contact person, phone, email, address, notes and status. Details show receivables, payables, receipts, payments and balances or history by currency. Referenced contacts can be deactivated and retained.

### 5.5 Accounts

Bank and cash accounts have a name, type, currency, opening balance, status and notes. A full bank account number is optional in version 1.0. Details show the current balance, transaction history and trends.

Transfers move funds between accounts of the same currency. Record both legs in one transaction and prevent duplicate submissions. Reject insufficient funds unless an explicit overdraft feature is introduced.

### 5.6 Reminders

Views cover the next seven days, the month calendar and overdue items. Bills can have multiple reminders set seven days before, three days before, on the due date or at a custom time. Repeated overdue reminders are disabled by default.

Show reminders for valid, unsettled bills. Cancel pending reminders upon settlement and recalculate relative reminders when the due date changes. Turning off an individual reminder retains the bill. Reminders remain visible in the app when device notifications are unavailable. The cloud design restores local schedules after a restart, upgrade or sign-in.

### 5.7 Attachments

Support camera, photo library and file picker inputs, image and PDF preview, and removal. Store metadata in the database and files in controlled object storage. Check user and tenant access for each request.

### 5.8 Sign-in and accounts

The cloud design supports phone verification codes, sign-out, session expiry and account recovery. Version 1.0 defaults to an owner role. Every business record carries a `tenant_id` that the server validates. Tenant membership, roles and permissions are planned extensions.

## 6. Nonfunctional requirements

### 6.1 Security

Use HTTPS and secure credential storage. Validate identity, tenant membership and resource permissions at the server. Keep attachments private. Exclude passwords, verification codes, full tokens and sensitive attachment contents from logs. Encrypt backups and restrict access.

### 6.2 Reliability

Make critical writes idempotent. Preserve transactional consistency across bills, transactions and accounts. Rebuild caches from active transactions. Version database migrations and verify backup and restoration.

### 6.3 Initial performance targets

On the agreed test device and typical dataset, target cold start within 3 seconds, cached dashboard essentials within 1 second and routine list interactions within 500 ms. For the planned API, target P95 within 1 second for routine requests and within 2 seconds for dashboard statistics.

## 7. Version 1.0 scope

The planned scope includes cloud sign-in, dashboard, receivables, payables, transactions, contacts, accounts, transfers, reminders, attachments and separate currency reporting.

Deferred features include bank feeds, automatic currency conversion, full double-entry accounting, tax filings, inventory, approval workflows, document recognition and automated bank reconciliation.

## 8. Acceptance criteria

- Active linked transactions determine bill amounts, and active transactions determine recognized income and expenses.
- Account caches rebuild from active transactions and periodic reconciliation repairs discrepancies.
- Transfers are independent of operating income and expenses.
- Currency reporting remains separate.
- Reminders respond to settlement and cancellation.
- Tenant and attachment permissions are enforced.
- Network failures and retries preserve single-entry accounting for each submission.

## 9. Suggested phases

1. **Core workflow** covers sign-in, bills, transactions, contacts, accounts, calculations and the basic dashboard.
2. **Reminders and analysis** adds multiple reminders, the calendar, overdue items, charts, filters, attachments and scheduled balance checks.
3. **Extensions** adds collaboration, roles, cloud notifications, offline conflict resolution, conversion and additional reports.
