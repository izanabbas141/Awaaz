# Database

MongoDB, replica set `awaazLocal`, database `awaaz`. A replica set is required because MongoDB transactions need one.

## Collections

Every business record has `tenantId` (the business) and `id` (UUID). Money is whole rupees; `day` is an Asia/Karachi calendar day.

| Collection | Holds | Important fields |
|---|---|---|
| `businesses` | Shops | name, phone, seq, language, address, logo, settings |
| `phoneLogins` | Customers who have logged in | phone, language |
| `customers` | Customers of a shop | name, phone, address, archived, version |
| `invoices` | Bills | number, customerId, items[], subtotal, discount, tax, total, paid, status, dueDate, day |
| `payments` | Money received or returned | invoiceId, amount (negative for a refund or reversal), method, receipt, kind, balance |
| `discounts` | Discount history | number, amount, percent |
| `stock` | Products and stock | name, key, price, purchasePrice, quantity, lowStock, sku, barcode |
| `inventoryMovements` | Every stock change | productId, delta, balance, reason, ref |
| `suppliers`, `purchases`, `supplierPayments` | Buying | name, items[], total, paid |
| `expenses` | Costs | category, amount, note, voided |
| `reminders` | Sent and planned reminders | status, dueAt, amount |
| `notifications` | Notices for customers and owner | eventId, audience, kind, readAt |
| `commands` | Prepared and completed commands; also the outbox | status, transcript, english, actions, outputs, domainEvents, eventsPublished, revision |
| `auditLogs` | Who changed what | commandId, action, method, summary, reason |
| `events`, `processed` | Received Kafka events and which group handled them | eventId, group |
| `shares` | Hash of invoice link tokens | hash, invoiceId, expiresAt |
| `counters` | Next document numbers | name, value |
| `otps`, `sessions` | Hashed codes and refresh tokens; removed automatically on expiry | hash, attempts, expiresAt |
| `migrations` | Upgrades already applied | id, at |

## Unique indexes

| Rule | Index |
|---|---|
| A phone belongs to one customer per shop | `customers {tenantId, phone}` |
| A bill, purchase or expense number is used once per shop | `{tenantId, number}` |
| A product or supplier name is used once per shop | `stock {tenantId, name}`, `suppliers {tenantId, key}` |
| An event creates one notice and is handled once per group | `notifications {tenantId, eventId}`, `processed {tenantId, eventId, group}` |
| A retried request creates one command | `commands {tenantId, clientKey}` (partial) |
| Also | `businesses {phone, seq}`, `phoneLogins {phone}`, `sessions {id}`, `otps {phone}`, `shares {hash}`, `counters {tenantId, name}` |

Compound indexes such as `invoices {tenantId, day}`, `invoices {tenantId, customerId}`, `payments {tenantId, day}` and `commands {tenantId, createdAt}` serve the lists and reports. The complete list is in `src/store.js`. `otps` and `sessions` have expiry (TTL) indexes.

## Transactions and simultaneous work

- Confirming runs `Commands.complete` in one transaction with snapshot reads and majority writes. If one action fails, none is saved.
- Stock, invoices and payments are updated only if the value read earlier is still the same. Two people selling the last item at the same moment: one succeeds, the other sees `INSUFFICIENT_STOCK`.
- Customers, products and suppliers carry a `version`. An edit based on an old copy is refused.
- Records are archived, cancelled or voided, not deleted.

## Validation

The database itself refuses invoices, payments, customers and expenses without a business, with fractional amounts, or with a wrong phone format. The level is `moderate`: older documents that do not match stay readable.

## Migrations

Migrations in `src/migrations.js` only add fields, run once and can be repeated safely. The app applies them when it starts; the launcher makes a backup first. By hand: `npm run migrate`.

## Backup and restore

**Back up:** run `BACKUP_DATABASE.bat`, or `npm run backup`. Every collection is written to a new folder in `%LOCALAPPDATA%\AwaazBackups`, then read again and compared by count and SHA-256. Login codes and sessions are left out. The folder contains customer details, so keep it private.

**Restore:** always into a new database; an existing one is never overwritten.

```powershell
npm run restore -- "C:\Users\you\AppData\Local\AwaazBackups\awaaz-2026-12-26T10-00-00"
```

Then set the printed name as `MONGO_DB` in `.env.local` and restart. Check the records before you delete anything old.

**Single business:** the owner can download their own records in Settings.

Copy backups to another disk regularly. One laptop is one point of failure.
