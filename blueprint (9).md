# SOENA MANAGEMENT — Owner-only Rental Business Management

**Blueprint v3.1-draft | 15 December 2026 | Android-first | Bahasa Indonesia**

Dokumen ini menggantikan v3.0. Keputusan owner 15 Desember 2026 berlaku. Tidak ada phase discovery. Semua task NOT_STARTED; tidak ada build/test aktual. Kebijakan yang dikonfirmasi owner berlaku; detail teknis tambahan di bawah merupakan rancangan yang harus diverifikasi. Satu owner, satu bisnis, satu lokasi, satu akun Clerk yang diizinkan. Tidak ada customer login, staff, RBAC, cabang, antrean walk-in, marketplace, payment gateway, WhatsApp, offline writes, full accounting atau Docker. Data penyewa hanya kontak transaksi internal. Browser untuk development; Android fisik wajib diuji. IDR integer, Asia/Jakarta, UTC epoch ms untuk timestamp.

## 1. Product contract

Owner dapat melihat semua aset, aset siap saat ini, aset disewa, aset sudah dipesan pada tanggal tertentu, aset perawatan/hilang/pensiun; stok fisik dan availability kalender adalah dua konsep berbeda. Owner mencatat penyewa, tanggal ambil/kembali, harga, DP, pelunasan, deposit, pengembalian parsial, denda, kerusakan, refund, pengeluaran, dan laporan arus kas. Owner menerima reminder dan daftar pekerjaan otomatis. Tidak ada akun penyewa atau pesan ke penyewa.

Default configurable: harga harian inklusif tanggal ambil dan kembali; buffer laundry satu hari kalender; DP minimum 30%; hold 24 jam (1440 menit), dapat diubah per booking; denda Rp50.000 per hari per transaksi; deposit configurable per kategori, wajib diisi owner sebelum kategori aktif; horizon booking 365 hari; reminder H-1 dan hari H pukul 09:00 WIB, overdue harian. Denda dihitung per hari kalender setelah tanggal jatuh tempo, bukan setiap 24 jam; owner boleh waive dengan alasan. Snapshot per rental; nilai default DP, buffer, hold dan denda telah disetujui. Batas awal 5.000 aset, 100 rental/hari sebagai target uji, bukan kapasitas terbukti. Paket pakaian dicatat sebagai beberapa aset dalam satu rental; katalog bundle reusable ditunda. Tidak menyimpan foto/nomor KTP; jaminan berupa deposit kategori. Kuitansi PDF melalui share-sheet, bukan integrasi WhatsApp API.

## 2. Architecture and diagrams

```mermaid
flowchart TD
 O[Owner Android / Expo Web] --> C[Clerk]
 O --> Q[Convex public queries and mutations]
 C --> Q
 Q --> A[requireOwner + validators]
 A --> D[(Convex DB)]
 A --> M[Media authorization]
 A --> E[Atomic audit and outbox]
 E --> W[Scheduler and Workpool]
 W --> N[Expo push to owner]
 W --> D
 O --> S[Sentry sanitized errors]
 G[GitHub CI] --> B[EAS Android build]
 G --> Q
```

```mermaid
flowchart TD
 L[Login owner] --> H[Dashboard]
 H --> I[Inventory]
 I --> I1[Tambah produk varian aset foto SKU]
 I --> I2[Filter semua siap disewa perawatan]
 H --> R[Rental dan kalender]
 R --> R1[Pilih penyewa dan tanggal]
 R1 --> R2[Cek konflik dan harga]
 R2 --> R3[Konfirmasi dan catat DP]
 R3 --> R4[Siapkan dan serahkan]
 R4 --> R5[Return dan inspeksi]
 R5 --> R6[Denda pelunasan refund]
 R6 --> R7[Selesai dan laundry]
 H --> F[Keuangan]
 F --> F1[Pemasukan pengeluaran laporan]
 H --> T[To-do reminder audit]
```

```mermaid
sequenceDiagram
 participant O as Owner
 participant A as App
 participant C as Convex
 participant W as Worker
 O->>A: Simpan reservasi
 A->>C: mutation with idempotency key
 C->>C: verify owner, conflict, price, allocation
 C->>C: commit rental invoice audit outbox atomically
 C-->>A: rental ID
 W->>C: claim due event
 W->>W: send owner push if due
 W->>C: record outcome and retry state
```

```mermaid
stateDiagram-v2
 [*] --> held
 held --> confirmed
 held --> expired
 held --> cancelled
 confirmed --> preparing
 confirmed --> cancelled
 preparing --> ready
 preparing --> cancelled
 ready --> active
 ready --> cancelled
 confirmed --> no_show
 preparing --> no_show
 ready --> no_show
 active --> partial_return
 active --> returned
 partial_return --> returned
 returned --> completed
```

```mermaid
stateDiagram-v2
 available --> preparing
 preparing --> ready
 preparing --> available
 ready --> rented
 ready --> available
 rented --> inspection
 rented --> lost
 inspection --> laundry
 inspection --> maintenance
 inspection --> lost
 laundry --> available
 laundry --> maintenance
 maintenance --> available
 maintenance --> retired
 available --> retired
 lost --> inspection
```

Future booking does not change physical status. Overdue is derived from dueAt and outstanding custody. Completion requires no outstanding items, settled invoice and zero refundable deposit; laundry may continue independently. Lost item remains unavailable until recovery or retirement. Extension checks all outstanding assets atomically; existing future booking is never silently displaced. Owner cannot override overlap or financial invariants.

```mermaid
flowchart TD
 R[Rental held] --> P{DP verified >= minimum}
 P -->|Yes| C[Confirmed]
 P -->|Deadline passed| X[Expired]
 C --> N{Pickup occurs}
 N -->|No show or cancel| F[Owner chooses refund and reason]
 N -->|Yes| A[Active custody]
 A --> I[Return or lost report]
 I --> L[Invoice and deposit settlement]
 L --> Q[Manual QC then available]
 F --> L
```

```mermaid
erDiagram
 CUSTOMERS ||--o{ PRIVACY_REQUESTS : requests
 RENTALS ||--o{ FITTINGS : schedules
 STOCKTAKES ||--o{ STOCKTAKE_ITEMS : contains
 ASSETS ||--o{ STOCKTAKE_ITEMS : observed
```

## 3. Stack dan version policy

Baseline kandidat warisan v3.0 (belum diverifikasi ulang): Expo SDK 58.0.0 / React Native 0.88 / React 19.3.0 / React Native Web 0.21.0; minimum Node 22.13.x menurut https://docs.expo.dev/versions/latest/ dan https://expo.dev/changelog/sdk-58. Clerk package @clerk/expo 4.18.5 tercantum mendukung Expo 54–58 di https://www.npmjs.com/package/@clerk/expo?activeTab=versions. Android compile SDK 37, target 36 menurut tabel Expo. JDK 17 sebagai baseline usulan. Node 22 LTS patch terbaru dalam major 22; pnpm 10; TypeScript 5.9; Git 2.x. Versi patch dan compatibility library lain belum diverifikasi langsung. Tidak mengarang versi: resolver deterministik M1 menghasilkan exact manifest dan lockfile, lalu human approval; tidak boleh lanjut jika peer conflict atau audit blocker. Ini gate instalasi, bukan redesign.

| Package | Policy / fungsi |
|---|---|
| expo, react, react-native, react-native-web, react-dom | SDK 58 template + Expo resolver |
| expo-router, expo-dev-client, expo-secure-store, expo-camera, expo-image, expo-image-picker, expo-notifications, expo-constants, expo-linking, expo-file-system, expo-print, expo-sharing, expo-crypto, expo-local-authentication, expo-image-manipulator | Expo SDK resolver |
| react-native-safe-area-context, react-native-screens, react-native-svg, @react-native-community/netinfo | Expo resolver |
| @clerk/expo | 4.18.5 exact, verify peers |
| convex, @convex-dev/workpool | stable npm dist-tag resolved once and exact pinned |
| @sentry/react-native | Expo resolver, source maps |
| react-hook-form, zod, @hookform/resolvers, zustand, date-fns, lucide-react-native, react-native-qrcode-svg | stable exact resolution once |
| typescript, eslint, eslint-config-expo, prettier, vitest, convex-test, @edge-runtime/vm, jest, jest-expo, @testing-library/react-native, @types/jest, eas-cli, expo-doctor, concurrently | compatible exact pins; Jest for RN, Vitest for backend |
| Maestro | stable CLI version recorded in toolchain manifest; run on Android emulator |

Never use floating latest in CI; commit pnpm-lock.yaml, packageManager, .node-version, docs/toolchain.json with versions and integrity. Expo-managed packages must pass expo install --check. No --force or --legacy-peer-deps. No unapproved dependency additions.


## 4. Data model and authorization

### 4.1 Database specification (Convex)

All tables below are required in Phase 2. Convex adds _id and _creationTime. Notation: `s` string, `n` number, `b` boolean, `id(T)` v.id(T), `?` optional, `[]` array, `enum(...)` literal union, `obj` explicit v.object. No v.any. Singleton business; no tenant discriminator or organizations table. All mutable rows have createdAt:n, updatedAt:n, revision:n (initial 0); immutable event rows have createdAt only. Timestamp UTC epoch ms. Index notation is ordered field list; no tenant prefix. Uniqueness enforced in atomic mutations, not assumed from Convex index. Foreign key existence and domain relationship validated before write. Archive instead of delete where referenced.

| Table | Fields (in addition to common fields) | Indexes | Constraints |
|---|---|---|---|
| users | tokenIdentifier:s, clerkUserId:s, displayName:s, email:s, active:b | by_token(tokenIdentifier);by_clerk(clerkUserId) | tokenIdentifier unique; global |
| settings | singletonKey:s, ownerUserId:id(users), currency:s, timezone:s, holdMinutes:n, bufferDays:n, minDpPercent:n, lateFee:n, reminderHour:n, maxHorizonDays:n, retentionDays:n | by_singleton(singletonKey) | one row with singletonKey=business |
| categories | name:s, active:b, deposit:n | by_name(name) | unique normalized name |
| products | categoryId:id(categories), name:s, description:s, active:b, photoIds:id(_storage)[] | by_category(categoryId);by_name(name) | archive referenced rows |
| variants | productId:id(products), size:s, color:s, price:n, pricing:enum(daily,fixed), active:b | by_product(productId) | price snapshot |
| assets | variantId:id(variants), sku:s, kind:enum(garment,accessory), status:enum(available,preparing,ready,rented,inspection,laundry,maintenance,lost,retired), condition:enum(good,fair,damaged), allocationRevision:n, location:s, photoIds:id(_storage)[] | by_sku(sku);by_variant(variantId,status);by_status(status) | SKU unique |
| customers | name:s, phone?:s, normalizedPhone?:s, email?:s, address?:s, notes?:s, warning?:s, archived:b, anonymizedAt?:n, lastTransactionAt?:n, legalHold:b | by_phone(normalizedPhone);by_name(name);by_retention(legalHold,lastTransactionAt) | duplicate warning, not forced unique |
| rentals | customerId:id(customers), code:s, status:enum(held,confirmed,preparing,ready,active,partial_return,returned,completed,cancelled,expired,no_show), eventDate?:s, pickupDate:s, returnDate:s, pickupAt:n, dueAt:n, holdExpiresAt?:n, policy:obj(holdMinutes:n,bufferDays:n,minDpPercent:n,lateFee:n,timezone:s), createdBy:id(users) | by_code(code);by_customer(customerId);by_due(status,dueAt);by_hold(status,holdExpiresAt) | code unique |
| rentalItems | rentalId:id(rentals), assetId:id(assets), variantId:id(variants), unitPrice:n, pricing:enum(daily,fixed), deposit:n, status:enum(reserved,ready,out,returned,lost,cancelled), actualPickupAt?:n, actualReturnAt?:n | by_rental(rentalId);by_asset(assetId) | one asset per rental |
| allocations | assetId:id(assets), rentalId?:id(rentals), rentalItemId?:id(rentalItems), maintenanceId?:id(maintenance), start:n, end:n, status:enum(hold,confirmed,blocked,released), expiresAt?:n | by_asset_start(assetId,start);by_rental(rentalId);by_expiry(status,expiresAt) | exactly one source; start<end |
| inspections | assetId:id(assets), rentalItemId?:id(rentalItems), kind:enum(before,after,maintenance), condition:enum(good,fair,damaged), passed:b, notes:s, photoIds:id(_storage)[], actorId:id(users), checklist:obj(label:s,passed:b)[] | by_asset(assetId,createdAt);by_item(rentalItemId) | immutable evidence |
| stockMovements | assetId:id(assets), fromStatus:s, toStatus:s, reason:s, actorId:id(users), rentalId?:id(rentals) | by_asset(assetId,createdAt) | immutable |
| maintenance | assetId:id(assets), kind:enum(laundry,repair), status:enum(queued,in_progress,qc,done,cancelled), dueAt:n, completedAt?:n, cost:n, notes:s | by_asset(assetId);by_due(status,dueAt) | QC required |
| invoices | rentalId:id(rentals), code:s, status:enum(open,settled,void), total:n | by_rental(rentalId);by_code(code) | one active invoice per rental |
| invoiceLines | invoiceId:id(invoices), rentalItemId?:id(rentalItems), kind:enum(rent,extension,discount,late,damage,adjustment), description:s, quantity:n, unitPrice:n, amount:n | by_invoice(invoiceId) | immutable signed amount; adjustment via new line |
| payments | invoiceId:id(invoices), amount:n, method:enum(cash,transfer,qris), status:enum(pending,verified,rejected), operationKey:s, reference?:s, actorId:id(users), verifiedBy?:id(users), receivedAt:n | by_invoice(invoiceId);by_operation(operationKey) | unique operation key |
| paymentReversals | paymentId:id(payments), amount:n, reason:s, actorId:id(users), operationKey:s | by_payment(paymentId);by_operation(operationKey) | immutable |
| depositEntries | rentalId:id(rentals), kind:enum(receive,apply,refund,reverse), amount:n, operationKey:s, actorId:id(users), invoiceId?:id(invoices), refundId?:id(refunds) | by_rental(rentalId);by_operation(operationKey) | immutable ledger |
| refunds | rentalId:id(rentals), source:enum(payment,deposit), paymentId?:id(payments), amount:n, status:enum(paid), reason:s, actorId:id(users), paidAt:n, operationKey:s | by_rental(rentalId);by_status(status);by_operation(operationKey) | record actual cash refund only; owner confirmation and reason |
| expenses | category:enum(laundry,repair,other), amount:n, occurredAt:n, notes:s, actorId:id(users), maintenanceId?:id(maintenance), operationKey:s | by_date(occurredAt);by_operation(operationKey) | immutable; reversal separate expense adjustment |
| expenseAdjustments | expenseId:id(expenses), amount:n, reason:s, actorId:id(users), operationKey:s | by_expense(expenseId);by_operation(operationKey) | immutable signed adjustment |
| counters | scope:s, value:n | by_scope(scope) | atomic unique scope |
| operationalTasks | kind:enum(prepare,inspect,laundry,repair,payment_check,conflict), rentalId?:id(rentals), assetId?:id(assets), maintenanceId?:id(maintenance), status:enum(pending,in_progress,completed,cancelled), priority:n, dueAt:n, title:s, dedupKey:s | by_due(status,priority,dueAt);by_dedup(dedupKey) | unique dedup key |
| taskExecutions | taskId:id(operationalTasks), actorId:id(users), action:enum(start,complete,cancel), notes:s, photoIds:id(_storage)[] | by_task(taskId,createdAt) | immutable |
| notifications | userId:id(users), title:s, body:s, kind:s, dedupKey:s, readAt?:n, rentalId?:id(rentals) | by_user(userId,createdAt);by_dedup(dedupKey) | unique recipient+event |
| deviceTokens | userId:id(users), token:s, platform:enum(android,ios), active:b, lastSeenAt:n | by_user(userId);by_token(token) | unique token; revoke on logout |
| notificationDeliveries | notificationId:id(notifications), deviceTokenId:id(deviceTokens), status:enum(pending,sent,failed,unknown), ticketId?:s, receiptId?:s, attempt:n, errorCode?:s | by_notification(notificationId);by_ticket(ticketId) | no sensitive payload |
| outboxEvents | kind:s, entityId:s, entityRevision:n, dedupKey:s, status:enum(pending,dispatched,failed), availableAt:n | by_due(status,availableAt);by_dedup(dedupKey) | atomic with domain write |
| jobs | eventId:id(outboxEvents), kind:s, status:enum(pending,running,retrying,succeeded,failed,cancelled), attempt:n, maxAttempts:n, nextRunAt:n, leaseUntil?:n, workId?:s, correlationId:s, lastErrorCode?:s | by_due(status,nextRunAt);by_event(eventId);by_lease(status,leaseUntil) | one logical job per event |
| jobExecutions | jobId:id(jobs), attempt:n, startedAt:n, finishedAt?:n, status:enum(running,succeeded,failed,unknown), errorCode?:s, durationMs?:n | by_job(jobId,attempt) | unique attempt |
| auditLogs | actorId?:id(users), action:s, entityType:s, entityId:s, correlationId:s, beforeJson?:s, afterJson?:s, reason?:s | by_entity(entityType,entityId,createdAt);by_actor(actorId,createdAt) | immutable; sanitized JSON allowlist |
| idempotencyKeys | actorId:id(users), operation:s, key:s, payloadHash:s, resultJson:s, expiresAt:n | by_key(actorId,operation,key);by_expiry(expiresAt) | unique composite |
| media | storageId:id(_storage), ownerType:s, ownerId?:s, uploaderId:id(users), contentType:s, size:n, status:enum(pending,attached,rejected) | by_storage(storageId);by_owner(ownerType,ownerId) | authorize access; orphan cleanup |


```mermaid
erDiagram
 USERS ||--|| SETTINGS : owns
 CATEGORIES ||--o{ PRODUCTS : groups
 PRODUCTS ||--o{ VARIANTS : has
 VARIANTS ||--o{ ASSETS : identifies
 CUSTOMERS ||--o{ RENTALS : contact
 RENTALS ||--o{ RENTAL_ITEMS : contains
 ASSETS ||--o{ RENTAL_ITEMS : assigned
 ASSETS ||--o{ ALLOCATIONS : blocks
 ASSETS ||--o{ INSPECTIONS : examined
 ASSETS ||--o{ MAINTENANCE : serviced
 RENTALS ||--|| INVOICES : billed
 INVOICES ||--o{ INVOICE_LINES : contains
 INVOICES ||--o{ PAYMENTS : receives
 PAYMENTS ||--o{ PAYMENT_REVERSALS : corrects
 RENTALS ||--o{ DEPOSIT_ENTRIES : holds
 RENTALS ||--o{ REFUNDS : refunds
 OPERATIONAL_TASKS ||--o{ TASK_EXECUTIONS : records
 OUTBOX_EVENTS ||--|| JOBS : dispatches
 JOBS ||--o{ JOB_EXECUTIONS : attempts
 NOTIFICATIONS ||--o{ NOTIFICATION_DELIVERIES : sends
```

Schema conventions: mutable common fields createdAt, updatedAt, revision; immutable inspections, stockMovements, invoiceLines, paymentReversals, depositEntries, expenses, expenseAdjustments, taskExecutions, auditLogs, refunds use createdAt only. Job execution mutable until terminal. Use explicit validators, no v.any. Unique keys enforced by indexed read and atomic write. Add paymentReversals.effectiveAt:n; depositEntries.effectiveAt:n; expenseAdjustments.effectiveAt:n; operationalTasks.completedAt?:n. Add indexes payments.by_received(receivedAt), paymentReversals.by_effective(effectiveAt), depositEntries.by_effective(effectiveAt), refunds.by_paid(paidAt), expenseAdjustments.by_effective(effectiveAt). `requireOwner(ctx)` reads identity, finds active user by tokenIdentifier, verifies singleton settings.ownerUserId and Clerk subject; reject otherwise. Bootstrap internal only; public signup disabled where supported. No actor ID from client. Owner recovery replaces binding only via audited trusted operator procedure.

| Additional table | Fields | Index / invariant |
|---|---|---|
| fittings | rentalId:id(rentals), scheduledAt:n, status:enum(planned,done,cancelled), alterationNotes?:s, measurements:obj(chestCm?:n,waistCm?:n,hipCm?:n,shoulderCm?:n,lengthCm?:n), consentAt:n | by_rental(rentalId);by_date(scheduledAt); private, purge with renter |
| stocktakes | code:s, status:enum(open,closed,cancelled), startedAt:n, closedAt?:n | by_code(code); one open session |
| stocktakeItems | stocktakeId:id(stocktakes), assetId:id(assets), expectedStatus:s, observed:enum(seen,missing,damaged), observedAt:n, reason?:s | by_session_asset(stocktakeId,assetId); unique pair |
| dailyRollups | day:s, rentReceipts:n, paymentRefunds:n, depositReceipts:n, depositRefunds:n, expenses:n, paymentCorrections:n, depositCorrections:n, expenseCorrections:n, depositApplied:n | by_day(day); one row per WIB date |
| rateBuckets | scope:s, windowStart:n, count:n | by_scope_window(scope,windowStart); bounded expiry |
| privacyRequests | customerId:id(customers), kind:enum(access,anonymize,legal_hold), status:enum(open,done,blocked), reasonCode:s, completedAt?:n | by_customer(customerId); no raw PII |

Add customers.retentionDueAt?:n and index by_retention_due(legalHold,retentionDueAt); add rentals.cancelReasonCode?:s, cancelledAt?:n, noShowAt?:n; add payments.verifiedAt?:n, rejectedAt?:n, rejectionReason?:s; add media.expiresAt?:n and by_expiry(status,expiresAt). Add allocations.by_asset_end(assetId,end) and enforce bounded active interval reads as specified below. Add indexes stocktakeItems.by_session(stocktakeId), rentals.by_event(eventDate), fittings.by_status_date(status,scheduledAt). Category deposit is snapshotted into rentalItems.deposit; no variant override. No raw personal data in immutable audit, ledger descriptions or job payloads. All additions are part of P02, not later schema design.

## 5. Domain rules and calculation contracts

Availability: interval [local pickup midnight, local return date + 1 + buffer midnight). Overlap iff existing.start < requested.end and requested.start < existing.end. Hold expires at server time; expired hold never blocks even before cleanup. Use indexed asset/start range, paginate or enforce bounded horizon without truncating conflicts. Atomic mutation reads range and patches allocationRevision; Convex OCC retries. All selected assets commit together or none. For current stock, ready now = physical available and no current allocation; future availability separately checks calendar and unresolved custody risk. Overdue custody blocks actual pickup. Maintenance blocks calendar until planned end and actual QC controls physical release. Never infer availability from product quantity alone.

Money: integer rupiah, safe integer, max transaction 1 billion baseline. Daily rent = unitPrice × inclusive days; fixed rent = unitPrice. Invoice total = sum signed lines; reject negative total. Net applied = verified payments minus reversals minus paid payment refunds plus applied deposits. Balance = invoice total minus net applied. Reject overpayment unless explicit refundable credit workflow; v1 reject. Deposit balance = received minus applied minus refunded plus signed corrections with linked original entry; no negative balance. Deposit receipt is cash inflow but not rental income. Deposit application is noncash reclassification, not second cash inflow. Payment refund and reversal must not both reduce the same amount. Atomic paid refund checks refundable capacity and reduces balance; no approval queue; invoice credit/discount required if refund would otherwise reopen settled invoice. Payment reversal means correction of erroneous record, not actual cash refund. Expenses immutable, corrections signed and linked. Maintenance cost creates expense once, no duplicate expense on completion. Cashflow period uses receivedAt/effectiveAt/occurredAt/paidAt, not creation timestamp. Show rental receipts, refunds, deposit movements, expenses, net cash and outstanding separately. Net cash is not accounting profit. Late fee preview = max(0, local return date minus due date) × snapshot daily rate; finalize once per rental at last item return, owner waiver signed discount line with reason. Partial returns do not reset due date. All writes with idempotency key and audit in same transaction. On timeout reconcile by key before retry. Store key/hash/result for 90 days; financial operation key durable. Audit allowlisted before/after, no contact details/tokens. Failed mutation telemetry outside rolled-back transaction.

## 6. UI and API contract

Navigation tabs: Beranda, Stok, Sewa, Keuangan, Lainnya. Lainnya: Kalender, Penyewa, Pekerjaan, Notifikasi, Pengaturan, Audit, Job monitor. Every screen handles loading, empty, error, retry, stale/offline, permission denied. Forms disable duplicate submit and retain pending key. No optimistic financial write. Lists page size 25 max 100. Search by normalized name/SKU; date filters inclusive local dates converted to half-open UTC ranges. All mutations take requestId plus validated fields; return entity ID/revision; edits take expectedRevision. Errors: UNAUTHENTICATED, FORBIDDEN, VALIDATION, NOT_FOUND, CONFLICT, STALE_REVISION, INVALID_STATE, IDEMPOTENCY_MISMATCH, PAYMENT_LIMIT, OFFLINE, INTERNAL. Expected domain errors displayed in Indonesian, not sent as Sentry crashes.

| Screen | Query | Mutation / action |
|---|---|---|
| Login | owner.me | Clerk sign-in/out/recovery |
| Dashboard | reports.summary | none |
| Stok list/detail | inventory.list, inventory.detail, inventory.counts | inventory.createProduct, createVariant, createAsset, updateAsset, retireAsset |
| Foto/QR | inventory.bySku, media.get | media.requestUpload, attach, reject |
| Penyewa | customers.list, customers.detail | customers.create, update, archive |
| Kalender | reservations.calendar, availability | reservations.hold, confirm, cancel, reschedule |
| Sewa detail | rentals.detail, rentals.list | rentals.prepare, ready, pickup, extend, returnItems, complete |
| Inspeksi | rentals.inspections | rentals.recordInspection |
| Keuangan | finance.invoice, finance.cashflow, finance.expenses | finance.recordPayment, verifyPayment, reversePayment, receiveDeposit, applyDeposit, requestRefund, approveRefund, payRefund, addCharge, waiveCharge, addExpense, adjustExpense |
| Pekerjaan | tasks.list | tasks.start, complete, cancel |
| Perawatan | maintenance.list | maintenance.start, recordQc, complete |
| Notifikasi | notifications.list | notifications.markRead, registerDevice, revokeDevice |
| Audit/job | audit.list, jobs.list, jobs.detail | jobs.retry |
| Pengaturan | settings.get | settings.update |

## 7. Repository and execution contract

```
app/(auth)/sign-in.tsx
app/(tabs)/{index,stock,rentals,finance,more}.tsx
app/_layout.tsx
src/features/{inventory,customers,reservations,rentals,finance,tasks,notifications,reports,settings}/
src/components/  src/lib/  src/theme/  src/hooks/
convex/schema.ts  convex/auth.config.ts  convex/convex.config.ts
convex/{owner,inventory,customers,reservations,rentals,finance,maintenance,tasks,notifications,reports,settings,audit,jobs,media}.ts
convex/lib/{auth,errors,money,dates,idempotency,audit,transitions}.ts
convex/crons.ts  convex/_generated/
tests/backend/  tests/ui/  .maestro/  .github/workflows/
docs/logbook/  docs/adr/  docs/runbooks/  docs/toolchain.json
blueprint.md  AGENTS.md  README.md  CHANGELOG.md  eas.json
```

Each numbered step below is a separate GitHub issue. Execute in order unless explicit independent dependency. Branch `feat/Pxx-Sxx-slug`; log `docs/logbook/Pxx/Sxx.md`. Record requirement, start/end UTC, commands and exit codes, files, diff summary, tests and actual output, blockers, commit SHA, PR, reviewer. Never mark unrun test passed. Before code: read blueprint, inspect existing code, state plan; after code: lint/typecheck/relevant tests, review auth and data invariants, update log, PR CI. Stop on failed gate; fix within scope, no force install or bypass. Any spec change requires ADR and owner approval. Every phase ends with staging demonstration where feasible. No discovery phase.

## 8. Detailed execution roadmap

### Release A — MVP

### Phase 01 — Toolchain and dependency installation

P01-S00 wajib selesai sebelum instalasi. Linux/macOS: gunakan official Node/pnpm/JDK installers atau version manager, Android Studio SDK Manager, set JAVA_HOME dan ANDROID_HOME (Linux ~/Android/Sdk; macOS ~/Library/Android/sdk), tambahkan platform-tools/emulator ke PATH shell; gunakan image sesuai arsitektur host dan verifikasi adb devices. Windows: install Git, Node 22 LTS, JDK 17, Android Studio stable via official installers; record exact versions. Set JAVA_HOME and ANDROID_HOME (typically %LOCALAPPDATA%\\Android\\Sdk), add platform-tools and emulator to PATH. SDK Manager install platform 37, build tools compatible with Expo, platform-tools, emulator, Google APIs x86_64 image; enable virtualization and create AVD. Verify in PowerShell:

```powershell
node -v; npm -v; git --version; java -version; adb version
npm install -g pnpm@10
pnpm -v
adb devices
```

M1.2 Scaffold repository: `npx create-expo-app@latest soena-management --template default@sdk-58` (template tag must be verified via npm before execution; if absent stop and use official SDK 58 scaffold instructions with recorded approval). `cd soena-management`; remove competing lockfiles only in new scaffold; `pnpm install`; set `.npmrc` save-exact=true; record pnpm exact version in packageManager and Node exact in .node-version. `git init` if not initialized. Create private GitHub repository and initial branch. No secrets committed.

M1.3 Install native dependencies:

```powershell
pnpm exec expo install expo-router expo-dev-client expo-secure-store expo-camera expo-image expo-image-picker expo-notifications expo-constants expo-linking expo-file-system expo-print expo-sharing expo-crypto expo-local-authentication expo-image-manipulator react-native-safe-area-context react-native-screens react-native-svg @react-native-community/netinfo @sentry/react-native react-native-web react-dom
pnpm add -E @clerk/expo@4.18.5 convex @convex-dev/workpool react-hook-form zod @hookform/resolvers zustand date-fns lucide-react-native react-native-qrcode-svg
pnpm add -D -E typescript@5.9 prettier vitest convex-test @edge-runtime/vm @testing-library/react-native @types/jest eas-cli expo-doctor concurrently
pnpm exec expo install eslint eslint-config-expo jest jest-expo --dev
pnpm exec expo install --check
pnpm exec expo-doctor
pnpm list --depth 0 --json > dependency-versions.json
pnpm audit
```

Normalize Expo-selected direct dependency ranges to installed exact versions without changing resolved packages; rerun install and expo check. Verify Clerk/Convex/Workpool peer compatibility, no unsupported native modules. Record exact version of create-expo-app, Node, pnpm, JDK, Android tools, Maestro, all direct dependencies and lockfile hash in docs/toolchain.json. No bypass. M1.4 configure scripts dev:web=`expo start --web`, dev:mobile=`expo start --dev-client`, dev:backend=`convex dev`, dev=`concurrently -k "pnpm dev:web" "pnpm dev:backend"`, typecheck=`tsc --noEmit`, lint=`expo lint`, test:backend=`vitest run`, test:ui=`jest --runInBand`. Strict tsconfig extends expo/tsconfig.base, noUncheckedIndexedAccess, path alias @/* to src/*. Separate Vitest backend and Jest UI configs; backend environment edge-runtime and convex-test fixtures. Gate: clean clone frozen install, web renders, emulator boots, doctor passes, exact manifest committed. No client data.



#### Task breakdown (Phase 01)

Dependency: none. Status: NOT_STARTED.


#### P01-S00 — Blocking compatibility verification

**Tujuan:** Manifest versi exact berdasarkan bukti resmi

**Prasyarat dan target file:** kontrak bagian 1–7 dan step sebelumnya; `docs/toolchain.json`.

**Cara membangun:**
1. Buka release notes Expo, tabel SDK dan Android, Clerk Expo, Convex Workpool, Sentry, Maestro; catat URL, tanggal dan versi aktual. Baseline lama bukan bukti.
2. Gunakan npm view PACKAGE@VERSION version engines peerDependencies dist.integrity; verifikasi template create-expo-app dan Node/pnpm. Catat semua direct dependencies termasuk expo-local-authentication dan expo-image-manipulator.
3. Jika SDK 58 atau versi Clerk tidak tersedia/kompatibel, STOP dan ajukan ADR versi pengganti; jangan install paksa.
4. Setelah scaffold jalankan expo install --check, expo-doctor, frozen install dan native build; commit manifest dan lockfile exact.

**Target akhir:** Manifest versi exact berdasarkan bukti resmi; tidak ada versi asumsi yang dipakai tanpa verifikasi.

**Verifikasi:**
- Versi tidak tersedia atau peer conflict harus memblokir.
- Clean clone pada runner CI menghasilkan lockfile identik.

**Evidence / recovery / gate:** jalankan `pnpm typecheck`, `pnpm lint` dan suite terkait yang telah tersedia; simpan output, exit code, SHA, PR, CI URL dan actual vs expected di `docs/logbook/P01/P01-S00.md`. Jika gagal, hentikan merge, pertahankan data dan perbaiki penyebab; jangan bypass.

#### P01-S01 — Install Windows tools

**Tujuan:** Install Windows tools. Hasil yang harus dapat dibuktikan: PowerShell baru mengenali node, pnpm, git, java dan adb; cocokkan versi dengan manifest.

**Prasyarat dan target file:** `docs/toolchain.json`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p01-s01` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Record node -v, npm -v, git --version, java -version, adb version.
   2. verify PATH and virtualization.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P01/P01-S01.md`; push branch dan buka PR dengan evidence.

**Target akhir:** PowerShell baru mengenali node, pnpm, git, java dan adb; cocokkan versi dengan manifest. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P01-S01-A | PowerShell baru mengenali node, pnpm, git, java dan adb; cocokkan versi dengan manifest |
| P01-S01-B | PATH salah atau JDK berbeda harus menghentikan setup |
| P01-S01-C | Regression: `pnpm install --frozen-lockfile` dan script yang sudah tersedia pada step ini; gate penuh pada akhir P01; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** transkrip versi dan lokasi executable; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P01-S02 — Create emulator

**Tujuan:** Create emulator. Hasil yang harus dapat dibuktikan: AVD boot sampai launcher; adb shell getprop ro.build.version.sdk sesuai image.

**Prasyarat dan target file:** `docs/logbook/P01`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p01-s02` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Boot AVD.
   2. adb devices must show device.
   3. record SDK and image versions.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P01/P01-S02.md`; push branch dan buka PR dengan evidence.

**Target akhir:** AVD boot sampai launcher; adb shell getprop ro.build.version.sdk sesuai image. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P01-S02-A | AVD boot sampai launcher; adb shell getprop ro.build.version.sdk sesuai image |
| P01-S02-B | device offline atau unauthorized tidak boleh dianggap lulus |
| P01-S02-C | Regression: `pnpm install --frozen-lockfile` dan script yang sudah tersedia pada step ini; gate penuh pada akhir P01; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** adb devices -l dan screenshot emulator; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P01-S03 — Scaffold Expo

**Tujuan:** Scaffold Expo. Hasil yang harus dapat dibuktikan: scaffold bersih membuka route awal di browser.

**Prasyarat dan target file:** `package.json, app/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p01-s03` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Run scaffold command above.
   2. remove example screens only after baseline launch.
   3. git init and private repo.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P01/P01-S03.md`; push branch dan buka PR dengan evidence.

**Target akhir:** scaffold bersih membuka route awal di browser. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P01-S03-A | scaffold bersih membuka route awal di browser |
| P01-S03-B | clone tanpa .env pribadi tetap bisa memasang dependency |
| P01-S03-C | Regression: `pnpm install --frozen-lockfile` dan script yang sudah tersedia pada step ini; gate penuh pada akhir P01; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** commit scaffold dan screenshot; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P01-S04 — Install dependencies

**Tujuan:** Install dependencies. Hasil yang harus dapat dibuktikan: frozen install pada runner Linux dan Windows berhasil.

**Prasyarat dan target file:** `package.json, pnpm-lock.yaml`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p01-s04` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Run native and JS commands above.
   2. inspect peer requirements.
   3. exact pin resolved versions.
   4. no force.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P01/P01-S04.md`; push branch dan buka PR dengan evidence.

**Target akhir:** frozen install pada runner Linux dan Windows berhasil. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P01-S04-A | frozen install pada runner Linux dan Windows berhasil |
| P01-S04-B | ubah manifest tanpa lockfile: frozen install gagal |
| P01-S04-C | Regression: `pnpm install --frozen-lockfile` dan script yang sudah tersedia pada step ini; gate penuh pada akhir P01; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** lockfile, daftar versi dan expo doctor; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P01-S05 — Configure scripts and strict TS

**Tujuan:** Configure scripts and strict TS. Hasil yang harus dapat dibuktikan: typecheck dan lint sukses pada kode valid.

**Prasyarat dan target file:** `tsconfig.json, package.json`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p01-s05` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Add scripts above.
   2. run pnpm typecheck and pnpm lint.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P01/P01-S05.md`; push branch dan buka PR dengan evidence.

**Target akhir:** typecheck dan lint sukses pada kode valid. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P01-S05-A | typecheck dan lint sukses pada kode valid |
| P01-S05-B | sisipkan assignment tipe salah dan lint violation sementara: masing-masing exit nonzero |
| P01-S05-C | Regression: `pnpm install --frozen-lockfile` dan script yang sudah tersedia pada step ini; gate penuh pada akhir P01; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** log positive dan negative control; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P01-S06 — Configure tests

**Tujuan:** Configure tests. Hasil yang harus dapat dibuktikan: backend fixture dan UI render dengan assertion nyata lulus.

**Prasyarat dan target file:** `vitest.config.ts, jest.config.js`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p01-s06` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. One passing backend fixture and UI render smoke.
   2. run both suites.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P01/P01-S06.md`; push branch dan buka PR dengan evidence.

**Target akhir:** backend fixture dan UI render dengan assertion nyata lulus. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P01-S06-A | backend fixture dan UI render dengan assertion nyata lulus |
| P01-S06-B | ubah expected value sementara: kedua runner gagal |
| P01-S06-C | Regression: `pnpm install --frozen-lockfile` dan script yang sudah tersedia pada step ini; gate penuh pada akhir P01; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** JUnit/coverage dan log negative control; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P01-S06A — Bootstrap GitHub CI before first feature merge

**Tujuan:** setiap push dan PR sejak fondasi mempunyai quality gate yang benar-benar berjalan.

**Cara membangun:** buat private repo, push bootstrap branch berisi scaffold, lockfile, test runner dan workflow sesuai bagian 8A. Jika GitHub membutuhkan default branch awal, commit bootstrap minimal sebagai pengecualian tercatat; segera aktifkan ruleset sebelum merge fitur. Tambahkan scripts coverage, format check, workflow lint dan secret scan. Jalankan CI tanpa cloud secrets. Buat PR negative-control dengan test gagal, pastikan merge diblokir, lalu revert perubahan sengaja tersebut. Konfigurasi required checks dan review oleh manusia; bila plan tidak mendukung enforcement, upgrade atau blokir release sampai kontrol ekuivalen disetujui.

**Target akhir:** CI aktif sebelum P01 selesai; seluruh push branch menjalankan checks, PR wajib green. CD belum melakukan deployment karena cloud belum tersedia; workflow staging disiapkan dengan gate eksplisit, bukan fake deploy.

**Verifikasi:** push valid menghasilkan run green; push test gagal menghasilkan run red; direct push main ditolak setelah ruleset aktif; PR tanpa secrets tetap berjalan; simpan run URL, screenshot ruleset, dan SHA. Tidak boleh menandai CD sukses sebelum deployment nyata di P02.

#### P01-S07 — Verify reproducibility

**Tujuan:** Verify reproducibility. Hasil yang harus dapat dibuktikan: clone baru dari SHA yang sama, install dan boot web/Android.

**Prasyarat dan target file:** `README.md, docs/toolchain.json`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p01-s07` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Fresh clone pnpm install --frozen-lockfile.
   2. expo doctor.
   3. web and Android smoke.
   4. record lockfile hash.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P01/P01-S07.md`; push branch dan buka PR dengan evidence.

**Target akhir:** clone baru dari SHA yang sama, install dan boot web/Android. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P01-S07-A | clone baru dari SHA yang sama, install dan boot web/Android |
| P01-S07-B | tidak ada file lokal tersembunyi yang diperlukan |
| P01-S07-C | Regression: `pnpm install --frozen-lockfile` dan script yang sudah tersedia pada step ini; gate penuh pada akhir P01; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** SHA, hash lockfile dan smoke report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


**Phase gate:** all P01 tasks accepted; relevant regression suite passes; update milestone summary with evidence and remaining nonblocking limitations.

### Phase 02 — Full schema and cloud foundation

Dependency: P01. Status: NOT_STARTED.

#### P02-S01 — Create isolated service environments

**Tujuan:** Create isolated service environments. Hasil yang harus dapat dibuktikan: tiga environment memiliki deployment URL dan project ID berbeda.

**Prasyarat dan target file:** `docs/runbooks/environments.md`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p02-s01` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Create dev/staging/prod Convex, Clerk, Expo, Sentry.
   2. document IDs without secrets.
   3. no production data.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P02/P02-S01.md`; push branch dan buka PR dengan evidence.

**Target akhir:** tiga environment memiliki deployment URL dan project ID berbeda. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P02-S01-A | tiga environment memiliki deployment URL dan project ID berbeda |
| P02-S01-B | staging key tidak boleh digunakan untuk production |
| P02-S01-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** matrix ID nonsecret; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P02-S02 — Environment configuration

**Tujuan:** Environment configuration. Hasil yang harus dapat dibuktikan: parser menerima config lengkap.

**Prasyarat dan target file:** `.env.example, .gitignore`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p02-s02` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Public Convex URL, Clerk publishable key, Sentry DSN, app env.
   2. server issuer and CI deploy tokens separate.
   3. test missing env fails clearly.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P02/P02-S02.md`; push branch dan buka PR dengan evidence.

**Target akhir:** parser menerima config lengkap. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P02-S02-A | parser menerima config lengkap |
| P02-S02-B | hapus setiap required key; error jelas tanpa membocorkan nilai |
| P02-S02-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** env validation tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P02-S03 — Initialize Convex

**Tujuan:** Initialize Convex. Hasil yang harus dapat dibuktikan: codegen menghasilkan API dan dataModel sesuai schema.

**Prasyarat dan target file:** `convex/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p02-s03` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. pnpm exec convex dev.
   2. choose dev deployment.
   3. codegen.
   4. verify generated API.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P02/P02-S03.md`; push branch dan buka PR dengan evidence.

**Target akhir:** codegen menghasilkan API dan dataModel sesuai schema. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P02-S03-A | codegen menghasilkan API dan dataModel sesuai schema |
| P02-S03-B | generated types stale menyebabkan CI gagal |
| P02-S03-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** diff codegen dan smoke query; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P02-S04 — Define validators and all tables

**Tujuan:** Define validators and all tables. Hasil yang harus dapat dibuktikan: setiap tabel dan index cocok dengan bagian database.

**Prasyarat dan target file:** `convex/schema.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p02-s04` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Translate section 4 field by field, enum by enum.
   2. add all indexes and common fields.
   3. no removed tables.
   4. codegen and typecheck.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P02/P02-S04.md`; push branch dan buka PR dengan evidence.

**Target akhir:** setiap tabel dan index cocok dengan bagian database. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P02-S04-A | setiap tabel dan index cocok dengan bagian database |
| P02-S04-B | enum salah, field wajib hilang dan index salah ditolak oleh runtime nyata |
| P02-S04-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** schema diff dan deployment validation; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P02-S05 — Schema fixture suite

**Tujuan:** Schema fixture suite. Hasil yang harus dapat dibuktikan: fixture tiap tabel dapat dibaca melalui index.

**Prasyarat dan target file:** `tests/backend/schema.test.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p02-s05` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Insert valid fixture for every table.
   2. reject missing required fields and invalid enum.
   3. verify index lookup and foreign ownership service tests.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P02/P02-S05.md`; push branch dan buka PR dengan evidence.

**Target akhir:** fixture tiap tabel dapat dibaca melalui index. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P02-S05-A | fixture tiap tabel dapat dibaca melalui index |
| P02-S05-B | invalid enum, missing field, foreign ID dan orphan reference ditolak sesuai layer |
| P02-S05-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** fixture matrix dan runtime test; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P02-S06 — Configure Clerk JWT

**Tujuan:** Configure Clerk JWT. Hasil yang harus dapat dibuktikan: token Clerk staging valid diterima Convex staging.

**Prasyarat dan target file:** `convex/auth.config.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p02-s06` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Set CLERK_JWT_ISSUER_DOMAIN using convex env set on dev.
   2. applicationID convex for JWT template.
   3. verify issuer and audience against official integration.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P02/P02-S06.md`; push branch dan buka PR dengan evidence.

**Target akhir:** token Clerk staging valid diterima Convex staging. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P02-S06-A | token Clerk staging valid diterima Convex staging |
| P02-S06-B | issuer/audience salah, expired token ditolak |
| P02-S06-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** auth integration report tanpa token; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P02-S07 — Root providers

**Tujuan:** Root providers. Hasil yang harus dapat dibuktikan: owner login dan query authenticated berhasil pada web dan Android.

**Prasyarat dan target file:** `app/_layout.tsx`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p02-s07` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. ClerkProvider then ConvexProviderWithClerk.
   2. native secure token cache and web compatible storage.
   3. signed-out query denied.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P02/P02-S07.md`; push branch dan buka PR dengan evidence.

**Target akhir:** owner login dan query authenticated berhasil pada web dan Android. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P02-S07-A | owner login dan query authenticated berhasil pada web dan Android |
| P02-S07-B | signed out, token expired dan loading tidak membocorkan data |
| P02-S07-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** UI tests dan staging smoke; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P02-S08 — Bootstrap owner

**Tujuan:** Bootstrap owner. Hasil yang harus dapat dibuktikan: bootstrap dua kali subject sama menghasilkan satu owner.

**Prasyarat dan target file:** `convex/owner.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p02-s08` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Internal bootstrap with verified Clerk subject.
   2. create org and owner atomically.
   3. reject second owner and repeat mismatch.
   4. dev seed synthetic data only.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P02/P02-S08.md`; push branch dan buka PR dengan evidence.

**Target akhir:** bootstrap dua kali subject sama menghasilkan satu owner. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P02-S08-A | bootstrap dua kali subject sama menghasilkan satu owner |
| P02-S08-B | subject berbeda ditolak tanpa perubahan data |
| P02-S08-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** count owner dan audit; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P02-S09 — Configure Sentry

**Tujuan:** Configure Sentry. Hasil yang harus dapat dibuktikan: synthetic exception tampil dengan release/environment benar.

**Prasyarat dan target file:** `src/lib/monitoring.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p02-s09` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Redact PII, replay off, sample traces 0.1.
   2. send synthetic exception.
   3. verify environment and source maps.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P02/P02-S09.md`; push branch dan buka PR dengan evidence.

**Target akhir:** synthetic exception tampil dengan release/environment benar. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P02-S09-A | synthetic exception tampil dengan release/environment benar |
| P02-S09-B | PII/token dummy tidak muncul pada event |
| P02-S09-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** event ID dan redaction test; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P02-S10 — Configure CI

**Tujuan:** Configure CI. Hasil yang harus dapat dibuktikan: PR valid dan staging deployment lulus.

**Prasyarat dan target file:** `.github/workflows/ci.yml`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p02-s10` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Pinned action SHA.
   2. frozen install, lint, typecheck, backend and UI tests, expo doctor.
   3. protected main and environment secrets.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P02/P02-S10.md`; push branch dan buka PR dengan evidence.

**Target akhir:** PR valid dan staging deployment lulus. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P02-S10-A | PR valid dan staging deployment lulus |
| P02-S10-B | PR dengan test gagal tidak bisa merge; deployment tanpa approval production ditolak |
| P02-S10-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** run URL dan ruleset evidence; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P02-S11 — Configure EAS

**Tujuan:** Configure EAS. Hasil yang harus dapat dibuktikan: APK development terinstal dan membuka app.

**Prasyarat dan target file:** `eas.json, app.config.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p02-s11` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Development client APK, staging preview APK, production AAB.
   2. distinct identifiers.
   3. eas build --profile development --platform android.
   4. install and smoke.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P02/P02-S11.md`; push branch dan buka PR dengan evidence.

**Target akhir:** APK development terinstal dan membuka app. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P02-S11-A | APK development terinstal dan membuka app |
| P02-S11-B | profile staging tidak mengarah ke prod |
| P02-S11-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** EAS build ID dan package ID; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P02-S12 — Verify environment isolation

**Tujuan:** Verify environment isolation. Hasil yang harus dapat dibuktikan: staging hanya membaca fixture staging.

**Prasyarat dan target file:** `docs/runbooks/environments.md`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p02-s12` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Staging cannot read dev/prod data.
   2. no production credentials in app or CI logs.
   3. schema deployed to dev and staging.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P02/P02-S12.md`; push branch dan buka PR dengan evidence.

**Target akhir:** staging hanya membaca fixture staging. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P02-S12-A | staging hanya membaca fixture staging |
| P02-S12-B | token dev terhadap staging ditolak |
| P02-S12-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** isolation report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


**Phase gate:** all P02 tasks accepted; relevant regression suite passes; update milestone summary with evidence and remaining nonblocking limitations.

### Phase 03 — Owner security and shared infrastructure

Dependency: P02. Status: NOT_STARTED.

#### P03-S01 — Implement requireOwner

**Tujuan:** Implement requireOwner. Hasil yang harus dapat dibuktikan: owner aktif dapat query dan mutation.

**Prasyarat dan target file:** `convex/lib/auth.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p03-s01` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Check identity, active user, org and subject on every public endpoint.
   2. test unauthenticated, unknown and disabled identities.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P03/P03-S01.md`; push branch dan buka PR dengan evidence.

**Target akhir:** owner aktif dapat query dan mutation. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P03-S01-A | owner aktif dapat query dan mutation |
| P03-S01-B | anonymous, unknown, disabled dan foreign ID ditolak tanpa writes |
| P03-S01-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** authorization matrix; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P03-S02 — Implement domain errors

**Tujuan:** Implement domain errors. Hasil yang harus dapat dibuktikan: domain error ditampilkan sebagai pesan Indonesia.

**Prasyarat dan target file:** `convex/lib/errors.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p03-s02` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Typed codes section 6.
   2. UI maps expected errors.
   3. unexpected errors sanitized.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P03/P03-S02.md`; push branch dan buka PR dengan evidence.

**Target akhir:** domain error ditampilkan sebagai pesan Indonesia. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P03-S02-A | domain error ditampilkan sebagai pesan Indonesia |
| P03-S02-B | unexpected error tidak menampilkan stack atau PII |
| P03-S02-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** error mapping tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P03-S03 — Implement date and money helpers

**Tujuan:** Implement date and money helpers. Hasil yang harus dapat dibuktikan: leap day dan WIB midnight benar; 100000+50000=150000.

**Prasyarat dan target file:** `convex/lib/dates.ts, money.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p03-s03` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Asia/Jakarta date boundaries and integer arithmetic.
   2. test month/year/leap day, zero, overflow.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P03/P03-S03.md`; push branch dan buka PR dengan evidence.

**Target akhir:** leap day dan WIB midnight benar; 100000+50000=150000. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P03-S03-A | leap day dan WIB midnight benar; 100000+50000=150000 |
| P03-S03-B | NaN, pecahan rupiah, overflow ditolak |
| P03-S03-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** boundary tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P03-S04 — Implement idempotency

**Tujuan:** Implement idempotency. Hasil yang harus dapat dibuktikan: request sama dua kali mengembalikan hasil sama.

**Prasyarat dan target file:** `convex/lib/idempotency.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p03-s04` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Canonical hash, indexed key, atomic result.
   2. test replay, mismatch, concurrent duplicate.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P03/P03-S04.md`; push branch dan buka PR dengan evidence.

**Target akhir:** request sama dua kali mengembalikan hasil sama. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P03-S04-A | request sama dua kali mengembalikan hasil sama |
| P03-S04-B | key sama payload beda ditolak; parallel replay hanya satu efek |
| P03-S04-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** count rows dan result equality; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P03-S05 — Implement audit

**Tujuan:** Implement audit. Hasil yang harus dapat dibuktikan: mutation sukses menghasilkan satu audit.

**Prasyarat dan target file:** `convex/lib/audit.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p03-s05` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Append successful change same mutation.
   2. allowlist fields.
   3. rollback test and no public update/delete.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P03/P03-S05.md`; push branch dan buka PR dengan evidence.

**Target akhir:** mutation sukses menghasilkan satu audit. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P03-S05-A | mutation sukses menghasilkan satu audit |
| P03-S05-B | mutation throw tidak meninggalkan audit sukses |
| P03-S05-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** atomicity test; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P03-S06 — Implement outbox

**Tujuan:** Implement outbox. Hasil yang harus dapat dibuktikan: event committed dikirim ke worker.

**Prasyarat dan target file:** `convex/jobs.ts, convex/convex.config.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p03-s06` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Install Workpool component config.
   2. atomic event insert, unique dedup key, dispatch and lease.
   3. test duplicate dispatch.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P03/P03-S06.md`; push branch dan buka PR dengan evidence.

**Target akhir:** event committed dikirim ke worker. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P03-S06-A | event committed dikirim ke worker |
| P03-S06-B | dispatch dua kali dan rollback tidak menggandakan efek |
| P03-S06-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** outbox state assertions; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P03-S07 — Implement job retry

**Tujuan:** Implement job retry. Hasil yang harus dapat dibuktikan: transient failure retry lalu sukses.

**Prasyarat dan target file:** `convex/jobs.ts, convex/crons.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p03-s07` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Concurrency 5, max attempts 5, backoff 30s/2m/10m/30m plus jitter.
   2. lease recovery, terminal failure, manual retry audit.
   3. no duplicate internal effects.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P03/P03-S07.md`; push branch dan buka PR dengan evidence.

**Target akhir:** transient failure retry lalu sukses. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P03-S07-A | transient failure retry lalu sukses |
| P03-S07-B | permanent failure terminal; lease expired recover; manual retry diaudit |
| P03-S07-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** fake clock attempt timeline; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P03-S08 — Implement design tokens

**Tujuan:** Implement design tokens. Hasil yang harus dapat dibuktikan: font scale 200% tetap terbaca dan target 48dp.

**Prasyarat dan target file:** `src/theme/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p03-s08` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Colors, spacing, typography, touch target 48dp.
   2. StyleSheet baseline.
   3. test contrast and text scaling.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P03/P03-S08.md`; push branch dan buka PR dengan evidence.

**Target akhir:** font scale 200% tetap terbaca dan target 48dp. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P03-S08-A | font scale 200% tetap terbaca dan target 48dp |
| P03-S08-B | kontras rendah dan overflow ditemukan |
| P03-S08-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** contrast report dan screenshot; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P03-S09 — Build shared UI

**Tujuan:** Build shared UI. Hasil yang harus dapat dibuktikan: form valid submit dan loading disable.

**Prasyarat dan target file:** `src/components/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p03-s09` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Button, input, date input, modal, list, empty/loading/error, toast, confirm dialog.
   2. web and Android tests.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P03/P03-S09.md`; push branch dan buka PR dengan evidence.

**Target akhir:** form valid submit dan loading disable. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P03-S09-A | form valid submit dan loading disable |
| P03-S09-B | invalid input, empty, error, double tap ditangani |
| P03-S09-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** RNTL assertions; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P03-S10 — Build owner shell

**Tujuan:** Build owner shell. Hasil yang harus dapat dibuktikan: owner login/logout dan tab navigation.

**Prasyarat dan target file:** `app/(auth), app/(tabs)`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p03-s10` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Login/recovery/logout, route guard, tabs, offline banner.
   2. logout revokes device token where registered.
   3. verify unknown user cannot enter.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P03/P03-S10.md`; push branch dan buka PR dengan evidence.

**Target akhir:** owner login/logout dan tab navigation. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P03-S10-A | owner login/logout dan tab navigation |
| P03-S10-B | unknown user dan offline write diblokir |
| P03-S10-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** Maestro smoke; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


**Phase gate:** all P03 tasks accepted; relevant regression suite passes; update milestone summary with evidence and remaining nonblocking limitations.


#### P03-S11 — MFA, app lock dan recovery

**Tujuan:** Akses owner terlindungi sejak MVP

**Prasyarat dan target file:** kontrak bagian 1–7 dan step sebelumnya; `convex/lib/auth.ts; src/features/security; docs/runbooks/account-recovery.md`.

**Cara membangun:**
1. Aktifkan MFA Clerk pada akun owner, uji sign-in dan recovery codes; simpan recovery codes offline milik owner, bukan repo. Verifikasi kemampuan plan dan enforcement server/provider.
2. Gunakan expo-local-authentication untuk app lock saat cold start dan setelah background 5 menit (usulan teknis); fallback autentikasi ulang Clerk. Biometrik bukan pengganti backend auth.
3. Runbook HP hilang: revoke seluruh sesi Clerk, revoke device tokens, suspend binding jika diperlukan, verifikasi identitas owner di luar aplikasi, rotasi kredensial dan audit pemulihan.
4. Rate limit mutation per owner/operation melalui indexed bucket atomik; usulan 60/min umum dan 10/min finansial; retry idempotent tidak menggandakan efek.

**Target akhir:** Akses owner terlindungi sejak MVP; MFA dan recovery drill nyata lulus.

**Verifikasi:**
- Akun tanpa MFA tidak lolos onboarding; sesi revoked ditolak setelah batas propagasi yang diukur.
- Biometrik gagal/cancel tidak membuka data; rate limit tidak membuat partial write.

**Evidence / recovery / gate:** jalankan `pnpm typecheck`, `pnpm lint` dan suite terkait yang telah tersedia; simpan output, exit code, SHA, PR, CI URL dan actual vs expected di `docs/logbook/P03/P03-S11.md`. Jika gagal, hentikan merge, pertahankan data dan perbaiki penyebab; jangan bypass.

### Phase 04 — Inventory and renter records

Dependency: P03. Status: NOT_STARTED.

#### P04-S01 — Category CRUD

**Tujuan:** Category CRUD. Hasil yang harus dapat dibuktikan: create rename archive category.

**Prasyarat dan target file:** `convex/inventory.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p04-s01` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Normalize name.
   2. prevent duplicate active category.
   3. archive only.
   4. audit.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P04/P04-S01.md`; push branch dan buka PR dengan evidence.

**Target akhir:** create rename archive category. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P04-S01-A | create rename archive category |
| P04-S01-B | nama normalized duplicate ditolak |
| P04-S01-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** row count dan audit; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P04-S02 — Product CRUD

**Tujuan:** Product CRUD. Hasil yang harus dapat dibuktikan: product dengan category aktif tampil.

**Prasyarat dan target file:** `convex/inventory.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p04-s02` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Validate category, name, description.
   2. archive referenced products.
   3. list and detail.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P04/P04-S02.md`; push branch dan buka PR dengan evidence.

**Target akhir:** product dengan category aktif tampil. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P04-S02-A | product dengan category aktif tampil |
| P04-S02-B | category invalid/archived dan delete referenced ditolak |
| P04-S02-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** backend tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P04-S03 — Variant CRUD

**Tujuan:** Variant CRUD. Hasil yang harus dapat dibuktikan: harga varian baru berlaku pada booking baru.

**Prasyarat dan target file:** `convex/inventory.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p04-s03` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Size/color, daily/fixed price, deposit.
   2. validate integer amounts.
   3. existing rental snapshot unchanged.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P04/P04-S03.md`; push branch dan buka PR dengan evidence.

**Target akhir:** harga varian baru berlaku pada booking baru. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P04-S03-A | harga varian baru berlaku pada booking baru |
| P04-S03-B | negative/fractional price ditolak; snapshot lama tetap |
| P04-S03-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** snapshot assertions; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P04-S04 — Physical asset CRUD

**Tujuan:** Physical asset CRUD. Hasil yang harus dapat dibuktikan: batch 50 menghasilkan 50 SKU unik.

**Prasyarat dan target file:** `convex/inventory.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p04-s04` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. One SKU per item, status available, condition and location.
   2. atomic counter.
   3. batch creation max 50.
   4. no quantity counter.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P04/P04-S04.md`; push branch dan buka PR dengan evidence.

**Target akhir:** batch 50 menghasilkan 50 SKU unik. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P04-S04-A | batch 50 menghasilkan 50 SKU unik |
| P04-S04-B | batch 51 dan concurrent duplicate ditolak |
| P04-S04-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** unique count; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P04-S05 — Media upload

**Tujuan:** Media upload. Hasil yang harus dapat dibuktikan: foto valid terpasang ke aset.

**Prasyarat dan target file:** `convex/media.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p04-s05` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Authorize upload, validate MIME and <=5MB, pending attachment, cleanup orphan after 24h.
   2. test cross-owner denial.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P04/P04-S05.md`; push branch dan buka PR dengan evidence.

**Target akhir:** foto valid terpasang ke aset. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P04-S05-A | foto valid terpasang ke aset |
| P04-S05-B | file >5MB, MIME palsu, foreign ID dan orphan cleanup diuji |
| P04-S05-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** storage integration report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P04-S06 — QR generation and scanner

**Tujuan:** QR generation and scanner. Hasil yang harus dapat dibuktikan: QR SKU dikenal membuka detail.

**Prasyarat dan target file:** `src/features/inventory/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p04-s06` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Encode opaque SKU, not PII.
   2. camera permission fallback manual input.
   3. verify Android device.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P04/P04-S06.md`; push branch dan buka PR dengan evidence.

**Target akhir:** QR SKU dikenal membuka detail. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P04-S06-A | QR SKU dikenal membuka detail |
| P04-S06-B | permission denied, QR asing, malformed payload tidak crash |
| P04-S06-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** physical device evidence; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P04-S07 — Stock filters and counts

**Tujuan:** Stock filters and counts. Hasil yang harus dapat dibuktikan: fixture tiap status menghasilkan filter tepat.

**Prasyarat dan target file:** `convex/inventory.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p04-s07` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. All, available now, rented, reserved today, laundry, repair, lost, retired.
   2. avoid double-counting overlapping categories.
   3. paginate.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P04/P04-S07.md`; push branch dan buka PR dengan evidence.

**Target akhir:** fixture tiap status menghasilkan filter tepat. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P04-S07-A | fixture tiap status menghasilkan filter tepat |
| P04-S07-B | reserved future tidak mengurangi available-now secara keliru |
| P04-S07-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** count reconciliation; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P04-S08 — Stock history and retirement

**Tujuan:** Stock history and retirement. Hasil yang harus dapat dibuktikan: retire aset bebas dengan alasan.

**Prasyarat dan target file:** `convex/inventory.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p04-s08` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Record status movement.
   2. reject retirement with active allocation/custody.
   3. reason required.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P04/P04-S08.md`; push branch dan buka PR dengan evidence.

**Target akhir:** retire aset bebas dengan alasan. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P04-S08-A | retire aset bebas dengan alasan |
| P04-S08-B | aset rented atau allocated tidak bisa retire |
| P04-S08-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** movement history; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P04-S09 — Inventory screens

**Tujuan:** Inventory screens. Hasil yang harus dapat dibuktikan: owner membuat aset dan menemukannya lewat search.

**Prasyarat dan target file:** `app/(tabs)/stock.tsx, src/features/inventory/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p04-s09` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. List, search, create/edit product/variant/assets, detail, photos, QR.
   2. loading/error/empty tests.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P04/P04-S09.md`; push branch dan buka PR dengan evidence.

**Target akhir:** owner membuat aset dan menemukannya lewat search. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P04-S09-A | owner membuat aset dan menemukannya lewat search |
| P04-S09-B | empty, network failure, invalid form, retry tidak duplikat |
| P04-S09-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** UI and E2E report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P04-S10 — Renter records

**Tujuan:** Renter records. Hasil yang harus dapat dibuktikan: kontak tanpa nomor telepon valid.

**Prasyarat dan target file:** `convex/customers.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p04-s10` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Name required, phone optional, duplicate warning, archive referenced contact.
   2. no login or invitation.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P04/P04-S10.md`; push branch dan buka PR dengan evidence.

**Target akhir:** kontak tanpa nomor telepon valid. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P04-S10-A | kontak tanpa nomor telepon valid |
| P04-S10-B | nama kosong ditolak; duplicate warning tidak merge otomatis |
| P04-S10-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** backend tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P04-S11 — Renter screens

**Tujuan:** Renter screens. Hasil yang harus dapat dibuktikan: pilih kontak lama dan buat inline.

**Prasyarat dan target file:** `src/features/customers/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p04-s11` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Search/select/create inline in rental.
   2. history projection.
   3. no KTP.
   4. test archive and reuse.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P04/P04-S11.md`; push branch dan buka PR dengan evidence.

**Target akhir:** pilih kontak lama dan buat inline. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P04-S11-A | pilih kontak lama dan buat inline |
| P04-S11-B | kontak archived tidak dipilih untuk rental baru |
| P04-S11-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** UI test; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


**Phase gate:** all P04 tasks accepted; relevant regression suite passes; update milestone summary with evidence and remaining nonblocking limitations.


#### P04-S12 — Media, fitting, stocktake dan privasi

**Tujuan:** Owner dapat mencatat kondisi fisik dan data penyewa secara aman

**Prasyarat dan target file:** kontrak bagian 1–7 dan step sebelumnya; `convex/media.ts; convex/fittings.ts; convex/stocktakes.ts; convex/privacy.ts`.

**Cara membangun:**
1. Kompres JPEG via expo-image-manipulator, max sisi 1600 px, max 2 MiB, max 5 foto/aset (usulan teknis); validasi MIME dan ukuran server, attach hanya storage milik upload session; hapus orphan setelah 24 jam lewat batch 50.
2. Fitting: eventDate terpisah dari pickup; ukuran cm opsional dengan consent, jadwal dan catatan alterasi; jangan ubah interval booking dari eventDate.
3. Stocktake: buka sesi, snapshot status saat scan, upsert observasi unik per aset; tampilkan selisih, tutup dengan alasan; perubahan stok melalui mutation domain, jangan auto mark lost.
4. Catatan warning penyewa faktual, dapat dikoreksi, tanpa blacklist otomatis. Buat privacy notice, akses/koreksi data dan job anonimisasi harian; retentionDueAt = transaksi terakhir + 24 bulan kalender, legal hold atau transaksi/deposit terbuka menunda purge.
5. Anonimisasi nama menjadi Penyewa anonim + ID internal, hapus kontak, ukuran, notes, foto terkait dan search keys; ledger tetap referensi ID pseudonim, audit hanya reason code. Backup expiry dan restore wajib menjalankan kembali purge sebelum akses.

**Target akhir:** Owner dapat mencatat kondisi fisik dan data penyewa secara aman; privacy job aktif sebelum data asli.

**Verifikasi:**
- Upload oversized dan akses storage asing ditolak; orphan attached tidak terhapus.
- Scan duplikat tidak menambah count; rented tidak otomatis hilang.
- Retention boundary, legal hold, transaksi aktif, restore dan anonimisasi diuji; ledger totals identik.

**Evidence / recovery / gate:** jalankan `pnpm typecheck`, `pnpm lint` dan suite terkait yang telah tersedia; simpan output, exit code, SHA, PR, CI URL dan actual vs expected di `docs/logbook/P04/P04-S12.md`. Jika gagal, hentikan merge, pertahankan data dan perbaiki penyebab; jangan bypass.

### Phase 05 — Calendar, reservation and pricing

Dependency: P04. Status: NOT_STARTED.

#### P05-S01 — Implement interval helper

**Tujuan:** Implement interval helper. Hasil yang harus dapat dibuktikan: interval adjacent tanpa buffer tidak overlap.

**Prasyarat dan target file:** `convex/lib/dates.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p05-s01` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Half-open local date range plus buffer.
   2. test adjacency and overlap.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P05/P05-S01.md`; push branch dan buka PR dengan evidence.

**Target akhir:** interval adjacent tanpa buffer tidak overlap. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P05-S01-A | interval adjacent tanpa buffer tidak overlap |
| P05-S01-B | overlap satu hari, leap day, end sebelum start |
| P05-S01-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** table-driven tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P05-S02 — Availability query

**Tujuan:** Availability query. Hasil yang harus dapat dibuktikan: aset bebas tersedia pada tanggal diminta.

**Prasyarat dan target file:** `convex/reservations.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p05-s02` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Read all relevant indexed allocations.
   2. ignore expired holds.
   3. report physical custody risk.
   4. test future booking and maintenance.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P05/P05-S02.md`; push branch dan buka PR dengan evidence.

**Target akhir:** aset bebas tersedia pada tanggal diminta. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P05-S02-A | aset bebas tersedia pada tanggal diminta |
| P05-S02-B | future allocation, maintenance, expired hold dan overdue custody diuji |
| P05-S02-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** availability matrix; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P05-S03 — Price preview

**Tujuan:** Price preview. Hasil yang harus dapat dibuktikan: 2 hari x 100000 = 200000.

**Prasyarat dan target file:** `convex/reservations.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p05-s03` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Compute snapshot daily/fixed prices and deposit.
   2. server recomputes at commit.
   3. test changed catalog price.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P05/P05-S03.md`; push branch dan buka PR dengan evidence.

**Target akhir:** 2 hari x 100000 = 200000. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P05-S03-A | 2 hari x 100000 = 200000 |
| P05-S03-B | harga berubah sebelum commit: server recompute dan minta konfirmasi |
| P05-S03-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** price snapshot test; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P05-S04 — Atomic hold

**Tujuan:** Atomic hold. Hasil yang harus dapat dibuktikan: hold dua aset commit seluruhnya.

**Prasyarat dan target file:** `convex/reservations.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p05-s04` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Validate selected unique assets, read conflicts, patch allocationRevision, create rental/items/allocations.
   2. all-or-nothing.
   3. concurrent test.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P05/P05-S04.md`; push branch dan buka PR dengan evidence.

**Target akhir:** hold dua aset commit seluruhnya. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P05-S04-A | hold dua aset commit seluruhnya |
| P05-S04-B | satu aset konflik: tidak ada rental/item/allocation parsial |
| P05-S04-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** parallel staging test; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P05-S05 — Confirm booking

**Tujuan:** Confirm booking. Hasil yang harus dapat dibuktikan: hold aktif menjadi confirmed dengan invoice.

**Prasyarat dan target file:** `convex/reservations.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p05-s05` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Check hold not expired, create invoice and lines, confirm allocations, audit/outbox.
   2. DP recorded in P07.
   3. pickup remains disabled until payment module.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P05/P05-S05.md`; push branch dan buka PR dengan evidence.

**Target akhir:** hold aktif menjadi confirmed dengan invoice. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P05-S05-A | hold aktif menjadi confirmed dengan invoice |
| P05-S05-B | expired hold dan replay tidak membuat invoice kedua |
| P05-S05-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** atomic assertions; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P05-S06 — Expire holds

**Tujuan:** Expire holds. Hasil yang harus dapat dibuktikan: clock melewati expiry membuat hold nonblocking.

**Prasyarat dan target file:** `convex/crons.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p05-s06` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Every 5 min bounded batch 100, release expired allocations.
   2. idempotent.
   3. query ignores expiry immediately.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P05/P05-S06.md`; push branch dan buka PR dengan evidence.

**Target akhir:** clock melewati expiry membuat hold nonblocking. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P05-S06-A | clock melewati expiry membuat hold nonblocking |
| P05-S06-B | cron berulang tidak membuat audit/event ganda |
| P05-S06-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** fake clock tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P05-S07 — Cancel reservation

**Tujuan:** Cancel reservation. Hasil yang harus dapat dibuktikan: cancel sebelum pickup melepaskan allocation.

**Prasyarat dan target file:** `convex/reservations.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p05-s07` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Only before pickup.
   2. release allocation and prep status.
   3. paid cancellation creates refund workflow, no destructive delete.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P05/P05-S07.md`; push branch dan buka PR dengan evidence.

**Target akhir:** cancel sebelum pickup melepaskan allocation. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P05-S07-A | cancel sebelum pickup melepaskan allocation |
| P05-S07-B | cancel setelah pickup ditolak; pembayaran tidak hilang |
| P05-S07-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** state and ledger tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P05-S08 — Reschedule reservation

**Tujuan:** Reschedule reservation. Hasil yang harus dapat dibuktikan: reschedule bebas memperbarui revision.

**Prasyarat dan target file:** `convex/reservations.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p05-s08` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Recheck all assets atomically, update price delta and revision.
   2. preserve prior booking on conflict.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P05/P05-S08.md`; push branch dan buka PR dengan evidence.

**Target akhir:** reschedule bebas memperbarui revision. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P05-S08-A | reschedule bebas memperbarui revision |
| P05-S08-B | konflik mempertahankan tanggal dan invoice lama |
| P05-S08-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** before/after comparison; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P05-S09 — Calendar and booking UI

**Tujuan:** Calendar and booking UI. Hasil yang harus dapat dibuktikan: owner booking lewat kalender.

**Prasyarat dan target file:** `src/features/reservations/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p05-s09` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Month/day list, date filters, availability, select renter/assets, price preview, confirmation and conflict message.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P05/P05-S09.md`; push branch dan buka PR dengan evidence.

**Target akhir:** owner booking lewat kalender. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P05-S09-A | owner booking lewat kalender |
| P05-S09-B | conflict, stale price dan network timeout tampil jelas |
| P05-S09-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** Maestro flow; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P05-S10 — Concurrency gate

**Tujuan:** Concurrency gate. Hasil yang harus dapat dibuktikan: parallel booking berbeda aset sukses.

**Prasyarat dan target file:** `tests/backend/reservations.test.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p05-s10` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Two simultaneous requests same asset/date: one succeeds.
   2. different dates succeed.
   3. expired hold and bundle of selected assets atomic.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P05/P05-S10.md`; push branch dan buka PR dengan evidence.

**Target akhir:** parallel booking berbeda aset sukses. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P05-S10-A | parallel booking berbeda aset sukses |
| P05-S10-B | 20 request aset/tanggal sama hanya satu logical winner |
| P05-S10-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** real staging concurrency report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


**Phase gate:** all P05 tasks accepted; relevant regression suite passes; update milestone summary with evidence and remaining nonblocking limitations.


#### P05-S11 — Bounded availability dan cancellation

**Tujuan:** Booking 24 jam, no-show dan konflik terjaga

**Prasyarat dan target file:** kontrak bagian 1–7 dan step sebelumnya; `convex/reservations.ts; tests/backend/reservations`.

**Cara membangun:**
1. Hold default 1440 menit, override deadline owner sebelum pickup; tidak ada persisted draft. Pending transfer tidak mengonfirmasi DP; hanya verified payment memenuhi 30%.
2. Cari kandidat varian per halaman 25 (maks 100); query allocation by_asset_end end>requested.start, filter start<requested.end; batasi horizon 365 hari, maksimal 100 blocking rows per aset, overflow fail closed dan tampilkan error; jangan truncate lalu menyatakan tersedia.
3. Cancel/no_show hanya sebelum custody keluar; no_show ditandai owner setelah pickup date berlalu; release allocations atomik dan audit. Expired hold tidak memblokir walau job belum jalan.
4. Jika ada pembayaran, owner memilih nominal refund 0 sampai kapasitas refundable dan alasan; credit/discount invoice dan paid refund dicatat atomik saat uang benar-benar keluar; sisa DP menjadi cancellation charge yang eksplisit, bukan pendapatan sewa terselubung. Deposit tidak hangus otomatis.

**Target akhir:** Booking 24 jam, no-show dan konflik terjaga; race staging minimal 20 putaran.

**Verifikasi:**
- 24 jam boundary, pending DP, override, no-show sebelum tanggal ditolak.
- Refund nol/sebagian/penuh, deposit terpisah, duplicate refund dan cancellation race.
- 5.000 aset synthetic; ukur read bytes, latency dan pagination; overflow tidak menghasilkan false availability.

**Evidence / recovery / gate:** jalankan `pnpm typecheck`, `pnpm lint` dan suite terkait yang telah tersedia; simpan output, exit code, SHA, PR, CI URL dan actual vs expected di `docs/logbook/P05/P05-S11.md`. Jika gagal, hentikan merge, pertahankan data dan perbaiki penyebab; jangan bypass.

### Phase 06 — Rental lifecycle and returns

Dependency: P05. Status: NOT_STARTED.

#### P06-S01 — Transition service

**Tujuan:** Transition service. Hasil yang harus dapat dibuktikan: transition legal menaikkan revision.

**Prasyarat dan target file:** `convex/lib/transitions.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p06-s01` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Implement state diagram allowlist.
   2. reject invalid transition and stale revision.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P06/P06-S01.md`; push branch dan buka PR dengan evidence.

**Target akhir:** transition legal menaikkan revision. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P06-S01-A | transition legal menaikkan revision |
| P06-S01-B | illegal transition dan stale revision ditolak |
| P06-S01-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** state matrix; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P06-S02 — Preparation

**Tujuan:** Preparation. Hasil yang harus dapat dibuktikan: prepare menghasilkan satu task dan movement.

**Prasyarat dan target file:** `convex/rentals.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p06-s02` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Create owner task, verify allocated asset, move physical status to preparing.
   2. audit movement.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P06/P06-S02.md`; push branch dan buka PR dengan evidence.

**Target akhir:** prepare menghasilkan satu task dan movement. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P06-S02-A | prepare menghasilkan satu task dan movement |
| P06-S02-B | aset bukan allocation rental ditolak |
| P06-S02-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** audit and task count; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P06-S03 — Pre-pickup QC

**Tujuan:** Pre-pickup QC. Hasil yang harus dapat dibuktikan: QC pass membuat item ready.

**Prasyarat dan target file:** `convex/rentals.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p06-s03` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Record inspection checklist, condition, photo optional.
   2. ready only if passed.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P06/P06-S03.md`; push branch dan buka PR dengan evidence.

**Target akhir:** QC pass membuat item ready. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P06-S03-A | QC pass membuat item ready |
| P06-S03-B | QC fail tidak dapat pickup |
| P06-S03-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** inspection assertions; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P06-S04 — Pickup

**Tujuan:** Pickup. Hasil yang harus dapat dibuktikan: ready item dengan DP cukup menjadi rented.

**Prasyarat dan target file:** `convex/rentals.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p06-s04` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Verify ready, actual custody free, DP threshold, owner confirmation.
   2. atomic item out/status rented.
   3. finance gate integrated P07.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P06/P06-S04.md`; push branch dan buka PR dengan evidence.

**Target akhir:** ready item dengan DP cukup menjadi rented. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P06-S04-A | ready item dengan DP cukup menjadi rented |
| P06-S04-B | DP kurang, QC gagal, custody occupied ditolak |
| P06-S04-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** atomic custody test; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P06-S05 — Extension

**Tujuan:** Extension. Hasil yang harus dapat dibuktikan: extend bebas memperbarui due dan invoice.

**Prasyarat dan target file:** `convex/rentals.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p06-s05` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Recheck all outstanding allocations, adjust invoice delta, dueAt and reminder revision.
   2. rollback on conflict.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P06/P06-S05.md`; push branch dan buka PR dengan evidence.

**Target akhir:** extend bebas memperbarui due dan invoice. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P06-S05-A | extend bebas memperbarui due dan invoice |
| P06-S05-B | future booking conflict rollback seluruh perubahan |
| P06-S05-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** snapshot comparison; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P06-S06 — Partial return

**Tujuan:** Partial return. Hasil yang harus dapat dibuktikan: return satu dari dua item hanya mengubah satu custody.

**Prasyarat dan target file:** `convex/rentals.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p06-s06` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Select outstanding items, record actual return and inspection, transition only selected assets.
   2. duplicate return rejected.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P06/P06-S06.md`; push branch dan buka PR dengan evidence.

**Target akhir:** return satu dari dua item hanya mengubah satu custody. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P06-S06-A | return satu dari dua item hanya mengubah satu custody |
| P06-S06-B | duplicate return tidak membuat inspection kedua |
| P06-S06-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** item and rental state; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P06-S07 — Full return and lost items

**Tujuan:** Full return and lost items. Hasil yang harus dapat dibuktikan: semua item resolved, lost tetap unavailable.

**Prasyarat dan target file:** `convex/rentals.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p06-s07` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Resolve all items.
   2. lost stays unavailable.
   3. damage charge candidate and laundry task.
   4. no auto-retire.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P06/P06-S07.md`; push branch dan buka PR dengan evidence.

**Target akhir:** semua item resolved, lost tetap unavailable. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P06-S07-A | semua item resolved, lost tetap unavailable |
| P06-S07-B | lost tidak otomatis available/retired |
| P06-S07-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** movement and task assertions; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P06-S08 — Late fee preview

**Tujuan:** Late fee preview. Hasil yang harus dapat dibuktikan: due 10 Des, return 12 Des menghasilkan 2 hari denda.

**Prasyarat dan target file:** `convex/rentals.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p06-s08` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Calculate local days overdue from snapshot.
   2. finalize once at last return.
   3. test partial return and waiver.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P06/P06-S08.md`; push branch dan buka PR dengan evidence.

**Target akhir:** due 10 Des, return 12 Des menghasilkan 2 hari denda. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P06-S08-A | due 10 Des, return 12 Des menghasilkan 2 hari denda |
| P06-S08-B | return tepat waktu nol; waiver tidak negatif |
| P06-S08-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** fee table tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P06-S09 — Completion

**Tujuan:** Completion. Hasil yang harus dapat dibuktikan: custody resolved, invoice dan deposit settled dapat complete.

**Prasyarat dan target file:** `convex/rentals.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p06-s09` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Require resolved custody, settled invoice, deposit resolved.
   2. archive not delete.
   3. test unpaid rejection.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P06/P06-S09.md`; push branch dan buka PR dengan evidence.

**Target akhir:** custody resolved, invoice dan deposit settled dapat complete. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P06-S09-A | custody resolved, invoice dan deposit settled dapat complete |
| P06-S09-B | unpaid atau deposit belum selesai ditolak |
| P06-S09-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** state tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P06-S10 — Rental screens

**Tujuan:** Rental screens. Hasil yang harus dapat dibuktikan: owner menjalankan pickup/return di UI.

**Prasyarat dan target file:** `src/features/rentals/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p06-s10` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. List active/upcoming/overdue/completed, detail timeline, pickup/return/extension forms.
   2. native and web smoke.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P06/P06-S10.md`; push branch dan buka PR dengan evidence.

**Target akhir:** owner menjalankan pickup/return di UI. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P06-S10-A | owner menjalankan pickup/return di UI |
| P06-S10-B | stale revision, duplicate tap dan offline tidak mengubah status palsu |
| P06-S10-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** native flow report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


**Phase gate:** all P06 tasks accepted; relevant regression suite passes; update milestone summary with evidence and remaining nonblocking limitations.


#### P06-S11 — Lost custody dan minimum maintenance

**Tujuan:** Aset hilang tidak dapat disewa kembali

**Prasyarat dan target file:** kontrak bagian 1–7 dan step sebelumnya; `convex/rentals.ts; convex/maintenance.ts`.

**Cara membangun:**
1. Tambahkan rented→lost dengan alasan wajib dan audit; rentalItem lost menyelesaikan custody fisik namun invoice damage tetap harus diselesaikan.
2. Buat conflict task untuk reservasi masa depan terdampak, jangan geser booking; pickup ditolak hingga aset diganti secara atomik.
3. MVP return inspection memindahkan aset ke laundry/maintenance; owner dapat menyelesaikan QC manual sebelum available. Otomasi tugas tetap Release B.

**Target akhir:** Aset hilang tidak dapat disewa kembali; alur return aman tanpa menunggu otomasi.

**Verifikasi:**
- Lost saat active, partial return, recovery via inspection, future pickup blocked.
- Tidak ada completion dengan saldo invoice/deposit terbuka.

**Evidence / recovery / gate:** jalankan `pnpm typecheck`, `pnpm lint` dan suite terkait yang telah tersedia; simpan output, exit code, SHA, PR, CI URL dan actual vs expected di `docs/logbook/P06/P06-S11.md`. Jika gagal, hentikan merge, pertahankan data dan perbaiki penyebab; jangan bypass.

### Phase 07 — Finance, fines and expenses

Dependency: P06. Status: NOT_STARTED.

#### P07-S01 — Invoice calculation

**Tujuan:** Invoice calculation. Hasil yang harus dapat dibuktikan: line 200000 minus diskon 20000 = 180000.

**Prasyarat dan target file:** `convex/finance.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p07-s01` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Sum signed lines, snapshot price, safe integers.
   2. reject negative total.
   3. test fixed/daily/discount.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P07/P07-S01.md`; push branch dan buka PR dengan evidence.

**Target akhir:** line 200000 minus diskon 20000 = 180000. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P07-S01-A | line 200000 minus diskon 20000 = 180000 |
| P07-S01-B | total negatif dan overflow ditolak |
| P07-S01-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** invoice arithmetic tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P07-S02 — Payment recording

**Tujuan:** Payment recording. Hasil yang harus dapat dibuktikan: cash 60000 terhadap invoice 200000 tersisa 140000.

**Prasyarat dan target file:** `convex/finance.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p07-s02` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Cash verified, transfer/QRIS pending or owner verified.
   2. durable operation key, receivedAt.
   3. reject overpayment.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P07/P07-S02.md`; push branch dan buka PR dengan evidence.

**Target akhir:** cash 60000 terhadap invoice 200000 tersisa 140000. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P07-S02-A | cash 60000 terhadap invoice 200000 tersisa 140000 |
| P07-S02-B | overpayment dan duplicate request ditolak/dedup |
| P07-S02-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** ledger assertions; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P07-S03 — Payment verification

**Tujuan:** Payment verification. Hasil yang harus dapat dibuktikan: pending transfer verified mengurangi outstanding.

**Prasyarat dan target file:** `convex/finance.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p07-s03` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Pending to verified/rejected only.
   2. verify balance atomically.
   3. DP gate uses verified net applied.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P07/P07-S03.md`; push branch dan buka PR dengan evidence.

**Target akhir:** pending transfer verified mengurangi outstanding. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P07-S03-A | pending transfer verified mengurangi outstanding |
| P07-S03-B | rejected dan repeated verification tidak mengurangi lagi |
| P07-S03-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** state and balance tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P07-S04 — Payment correction

**Tujuan:** Payment correction. Hasil yang harus dapat dibuktikan: reversal 20000 dari 60000 menyisakan 40000.

**Prasyarat dan target file:** `convex/finance.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p07-s04` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Append reversal linked original.
   2. prevent reversal exceeding remaining amount.
   3. reason and effectiveAt.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P07/P07-S04.md`; push branch dan buka PR dengan evidence.

**Target akhir:** reversal 20000 dari 60000 menyisakan 40000. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P07-S04-A | reversal 20000 dari 60000 menyisakan 40000 |
| P07-S04-B | reversal lebih dari remaining ditolak |
| P07-S04-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** linked ledger rows; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P07-S05 — Deposit receipt and application

**Tujuan:** Deposit receipt and application. Hasil yang harus dapat dibuktikan: deposit 100000 apply 30000 menyisakan 70000.

**Prasyarat dan target file:** `convex/finance.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p07-s05` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Separate ledger, receive/apply/refund.
   2. apply reduces invoice balance but not cash inflow.
   3. no negative balance.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P07/P07-S05.md`; push branch dan buka PR dengan evidence.

**Target akhir:** deposit 100000 apply 30000 menyisakan 70000. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P07-S05-A | deposit 100000 apply 30000 menyisakan 70000 |
| P07-S05-B | apply tidak menambah cash; apply berlebih ditolak |
| P07-S05-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** ledger reconciliation; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P07-S06 — Refund workflow

**Tujuan:** Refund workflow. Hasil yang harus dapat dibuktikan: refund dibayar sekali dan mengurangi cash.

**Prasyarat dan target file:** `convex/finance.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p07-s06` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Owner request/confirm/pay with reason.
   2. reserve capacity, reject duplicate pay, paidAt.
   3. payment and deposit sources separate.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P07/P07-S06.md`; push branch dan buka PR dengan evidence.

**Target akhir:** refund dibayar sekali dan mengurangi cash. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P07-S06-A | refund dibayar sekali dan mengurangi cash |
| P07-S06-B | refund melebihi capacity atau repeated pay ditolak |
| P07-S06-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** refund state tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P07-S07 — Denda and damage

**Tujuan:** Denda and damage. Hasil yang harus dapat dibuktikan: denda 2 hari x 50000 = 100000; waiver 20000 net 80000.

**Prasyarat dan target file:** `convex/finance.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p07-s07` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Finalize late fee once, manual damage charge, waiver as negative line with reason.
   2. test partial returns.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P07/P07-S07.md`; push branch dan buka PR dengan evidence.

**Target akhir:** denda 2 hari x 50000 = 100000; waiver 20000 net 80000. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P07-S07-A | denda 2 hari x 50000 = 100000; waiver 20000 net 80000 |
| P07-S07-B | finalize ulang tidak menambah line |
| P07-S07-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** invoice assertions; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P07-S08 — Expense management

**Tujuan:** Expense management. Hasil yang harus dapat dibuktikan: expense 25000 tercatat sekali.

**Prasyarat dan target file:** `convex/finance.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p07-s08` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Laundry/repair/other, amount, occurredAt, note.
   2. immutable record, signed adjustment.
   3. prevent duplicate maintenance expense.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P07/P07-S08.md`; push branch dan buka PR dengan evidence.

**Target akhir:** expense 25000 tercatat sekali. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P07-S08-A | expense 25000 tercatat sekali |
| P07-S08-B | duplicate maintenance expense dan amount negatif ditolak |
| P07-S08-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** cashflow assertions; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P07-S09 — Finance screens

**Tujuan:** Finance screens. Hasil yang harus dapat dibuktikan: owner mencatat DP dan expense via UI.

**Prasyarat dan target file:** `src/features/finance/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p07-s09` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Invoice, DP, outstanding, deposit, payment history, refund, expenses, date filters.
   2. explicit confirmation for money changes.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P07/P07-S09.md`; push branch dan buka PR dengan evidence.

**Target akhir:** owner mencatat DP dan expense via UI. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P07-S09-A | owner mencatat DP dan expense via UI |
| P07-S09-B | invalid amount, double tap dan cancel confirmation tidak menulis |
| P07-S09-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** UI/E2E report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P07-S10 — Integrate rental gates

**Tujuan:** Integrate rental gates. Hasil yang harus dapat dibuktikan: booking sampai settled dengan DP, partial return dan denda.

**Prasyarat dan target file:** `convex/rentals.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p07-s10` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Pickup threshold and completion enforce finance invariants.
   2. end-to-end booking to settlement with partial return and fine.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P07/P07-S10.md`; push branch dan buka PR dengan evidence.

**Target akhir:** booking sampai settled dengan DP, partial return dan denda. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P07-S10-A | booking sampai settled dengan DP, partial return dan denda |
| P07-S10-B | pickup DP kurang dan complete outstanding ditolak |
| P07-S10-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** full flow integration; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P07-S11 — Reconciliation tests

**Tujuan:** Reconciliation tests. Hasil yang harus dapat dibuktikan: fixture ledger menghasilkan expected cash dan outstanding.

**Prasyarat dan target file:** `tests/backend/finance.test.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p07-s11` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Verify cashflow and balances for DP, full pay, deposit apply/refund, waiver, reversal, refund and expense.
   2. concurrent duplicate tests.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P07/P07-S11.md`; push branch dan buka PR dengan evidence.

**Target akhir:** fixture ledger menghasilkan expected cash dan outstanding. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P07-S11-A | fixture ledger menghasilkan expected cash dan outstanding |
| P07-S11-B | parallel payment/refund tidak melebihi capacity |
| P07-S11-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** independent reconciliation; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


**Phase gate:** all P07 tasks accepted; relevant regression suite passes; update milestone summary with evidence and remaining nonblocking limitations.


#### P07-S12 — MVP report, PDF dan pilot gate

**Tujuan:** Owner dapat menjalankan bisnis inti secara aman

**Prasyarat dan target file:** kontrak bagian 1–7 dan step sebelumnya; `convex/reports.ts; src/features/receipts; docs/releases/mvp.md`.

**Cara membangun:**
1. Update dailyRollups atomik bersama setiap verified cash event/reversal/refund/deposit/expense; pending tidak masuk rollup. Gunakan WIB effective date; range max 366 hari, baca satu row/hari, pagination untuk detail. Rebuild per hari dengan cursor dan reconciliation sebelum publish.
2. Buat dashboard stok, jadwal, outstanding, cashflow; bedakan deposit, net cash dan pendapatan. Receipt PDF dari invoice server snapshot menggunakan expo-print, escape HTML, expo-sharing share-sheet; hapus temporary file setelah share/TTL; tidak ada WA API.
3. Jalankan semua security, concurrency, backup/restore, migration dan UAT P11 yang relevan sekarang; jangan menunggu Release C. Uji Android fisik dan Play internal testing dengan akun owner; production environment terpisah, approval dan signed AAB.
4. Pilot hanya setelah seluruh critical tests lulus, opening stock reconcile, owner sign-off dan rollback/recovery drill; jika gagal tetap synthetic staging.

**Target akhir:** Owner dapat menjalankan bisnis inti secara aman; MVP release manifest dan owner approval.

**Verifikasi:**
- Reconcile rollup vs ledger independen, midnight WIB, backdated correction, pending exclusion.
- PDF nominal benar, HTML injection escaped, share cancel aman.
- MVP E2E login→booking→DP→pickup→return→denda→refund→report; restore terbukti.

**Evidence / recovery / gate:** jalankan `pnpm typecheck`, `pnpm lint` dan suite terkait yang telah tersedia; simpan output, exit code, SHA, PR, CI URL dan actual vs expected di `docs/logbook/P07/P07-S12.md`. Jika gagal, hentikan merge, pertahankan data dan perbaiki penyebab; jangan bypass.

### Release B — Operational automation (execute after MVP gate below)

### Phase 08 — Owner to-do and garment maintenance

Dependency: P07. Status: NOT_STARTED.

#### P08-S01 — Task creation

**Tujuan:** Task creation. Hasil yang harus dapat dibuktikan: task per event tercipta satu kali.

**Prasyarat dan target file:** `convex/tasks.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p08-s01` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Dedup key per rental/asset/event.
   2. prepare, inspect, laundry, repair, payment_check, conflict.
   3. priority and dueAt.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P08/P08-S01.md`; push branch dan buka PR dengan evidence.

**Target akhir:** task per event tercipta satu kali. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P08-S01-A | task per event tercipta satu kali |
| P08-S01-B | duplicate event tidak menambah task |
| P08-S01-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** dedup assertions; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P08-S02 — Task execution

**Tujuan:** Task execution. Hasil yang harus dapat dibuktikan: start dan complete menambah execution history.

**Prasyarat dan target file:** `convex/tasks.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p08-s02` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Pending to in_progress to completed/cancelled.
   2. append taskExecutions.
   3. no assignment or customer queue.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P08/P08-S02.md`; push branch dan buka PR dengan evidence.

**Target akhir:** start dan complete menambah execution history. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P08-S02-A | start dan complete menambah execution history |
| P08-S02-B | illegal transition ditolak |
| P08-S02-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** state and log tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P08-S03 — Laundry lifecycle

**Tujuan:** Laundry lifecycle. Hasil yang harus dapat dibuktikan: laundry QC pass mengembalikan availability.

**Prasyarat dan target file:** `convex/maintenance.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p08-s03` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Queue after return, start, QC, complete.
   2. asset unavailable until QC passes.
   3. create allocation block.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P08/P08-S03.md`; push branch dan buka PR dengan evidence.

**Target akhir:** laundry QC pass mengembalikan availability. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P08-S03-A | laundry QC pass mengembalikan availability |
| P08-S03-B | QC fail dan active custody tetap blocked |
| P08-S03-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** allocation tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P08-S04 — Repair lifecycle

**Tujuan:** Repair lifecycle. Hasil yang harus dapat dibuktikan: repair selesai setelah QC.

**Prasyarat dan target file:** `convex/maintenance.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p08-s04` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Record damage, planned due, repair QC.
   2. failure remains maintenance.
   3. retirement only if no custody.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P08/P08-S04.md`; push branch dan buka PR dengan evidence.

**Target akhir:** repair selesai setelah QC. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P08-S04-A | repair selesai setelah QC |
| P08-S04-B | repair gagal tetap unavailable |
| P08-S04-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** state tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P08-S05 — Maintenance cost

**Tujuan:** Maintenance cost. Hasil yang harus dapat dibuktikan: maintenance expense tercatat sekali.

**Prasyarat dan target file:** `convex/maintenance.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p08-s05` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Create linked expense exactly once via finance helper.
   2. audit and idempotency.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P08/P08-S05.md`; push branch dan buka PR dengan evidence.

**Target akhir:** maintenance expense tercatat sekali. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P08-S05-A | maintenance expense tercatat sekali |
| P08-S05-B | retry setelah timeout tidak menambah expense |
| P08-S05-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** ledger count; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P08-S06 — Conflict work item

**Tujuan:** Conflict work item. Hasil yang harus dapat dibuktikan: overdue mengancam booking berikutnya menghasilkan task.

**Prasyarat dan target file:** `convex/tasks.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p08-s06` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Detect overdue custody threatening next booking.
   2. show owner replacement options, no auto-cancel.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P08/P08-S06.md`; push branch dan buka PR dengan evidence.

**Target akhir:** overdue mengancam booking berikutnya menghasilkan task. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P08-S06-A | overdue mengancam booking berikutnya menghasilkan task |
| P08-S06-B | tidak ada auto cancel atau replacement diam-diam |
| P08-S06-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** booking unchanged assertion; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P08-S07 — Owner work screens

**Tujuan:** Owner work screens. Hasil yang harus dapat dibuktikan: task list sorted priority/due.

**Prasyarat dan target file:** `src/features/tasks/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p08-s07` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Today, upcoming, overdue, completed.
   2. sort priority/due.
   3. maintenance detail and completion checklist.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P08/P08-S07.md`; push branch dan buka PR dengan evidence.

**Target akhir:** task list sorted priority/due. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P08-S07-A | task list sorted priority/due |
| P08-S07-B | empty dan failed completion ditampilkan |
| P08-S07-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** UI tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


**Phase gate:** all P08 tasks accepted; relevant regression suite passes; update milestone summary with evidence and remaining nonblocking limitations.

### Phase 09 — Owner notifications and automation

Dependency: P08. Status: NOT_STARTED.

#### P09-S01 — Device registration

**Tujuan:** Device registration. Hasil yang harus dapat dibuktikan: token owner terdaftar pada device.

**Prasyarat dan target file:** `convex/notifications.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p09-s01` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Request permission on physical Android, register Expo token, revoke on logout.
   2. never expose token in logs.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P09/P09-S01.md`; push branch dan buka PR dengan evidence.

**Target akhir:** token owner terdaftar pada device. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P09-S01-A | token owner terdaftar pada device |
| P09-S01-B | permission denied dan logout revoke; token tidak dilog |
| P09-S01-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** device report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P09-S02 — Reminder scheduling

**Tujuan:** Reminder scheduling. Hasil yang harus dapat dibuktikan: H-1 dan H 09 WIB dihitung benar.

**Prasyarat dan target file:** `convex/notifications.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p09-s02` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. H-1/day H 09:00 WIB and overdue daily.
   2. event key includes rental revision/date/type.
   3. reschedule invalidates stale jobs.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P09/P09-S02.md`; push branch dan buka PR dengan evidence.

**Target akhir:** H-1 dan H 09 WIB dihitung benar. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P09-S02-A | H-1 dan H 09 WIB dihitung benar |
| P09-S02-B | extension/cancel membuat revision lama stale |
| P09-S02-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** fake clock tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P09-S03 — In-app notification

**Tujuan:** In-app notification. Hasil yang harus dapat dibuktikan: notification unread menjadi read.

**Prasyarat dan target file:** `convex/notifications.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p09-s03` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Durable owner notification created once, unread count, mark read.
   2. no customer notification.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P09/P09-S03.md`; push branch dan buka PR dengan evidence.

**Target akhir:** notification unread menjadi read. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P09-S03-A | notification unread menjadi read |
| P09-S03-B | duplicate event tidak menambah unread |
| P09-S03-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** count assertions; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P09-S04 — Push worker

**Tujuan:** Push worker. Hasil yang harus dapat dibuktikan: mock ticket dan receipt sukses.

**Prasyarat dan target file:** `convex/jobs.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p09-s04` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. External I/O action via Workpool.
   2. record ticket and receipt.
   3. handle invalid token and transient failure.
   4. no exactly-once promise.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P09/P09-S04.md`; push branch dan buka PR dengan evidence.

**Target akhir:** mock ticket dan receipt sukses. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P09-S04-A | mock ticket dan receipt sukses |
| P09-S04-B | 429, timeout ambigu, invalid token, 5xx ditangani berbeda |
| P09-S04-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** provider contract tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P09-S05 — Reconciliation cron

**Tujuan:** Reconciliation cron. Hasil yang harus dapat dibuktikan: due batch diproses dan continuation berjalan.

**Prasyarat dan target file:** `convex/crons.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p09-s05` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Every 5 min due events, expired holds, overdue tasks, stuck jobs.
   2. bounded batch and continuation.
   3. test duplicate cron.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P09/P09-S05.md`; push branch dan buka PR dengan evidence.

**Target akhir:** due batch diproses dan continuation berjalan. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P09-S05-A | due batch diproses dan continuation berjalan |
| P09-S05-B | cron overlap tidak menggandakan event |
| P09-S05-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** bounded batch tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P09-S06 — Job monitor

**Tujuan:** Job monitor. Hasil yang harus dapat dibuktikan: failed job terlihat dan retry diaudit.

**Prasyarat dan target file:** `src/features/notifications/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p09-s06` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Show pending/running/retry/failed, attempt history, manual retry confirmation.
   2. redact provider payload.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P09/P09-S06.md`; push branch dan buka PR dengan evidence.

**Target akhir:** failed job terlihat dan retry diaudit. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P09-S06-A | failed job terlihat dan retry diaudit |
| P09-S06-B | retry running job ditolak; payload disanitasi |
| P09-S06-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** UI and backend tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P09-S07 — Native reminder test

**Tujuan:** Native reminder test. Hasil yang harus dapat dibuktikan: push diterima HP staging dan in-app tersedia.

**Prasyarat dan target file:** `tests/backend/notifications.test.ts, .maestro/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p09-s07` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Simulated clock and real device test.
   2. verify cancellation/extension suppress stale reminders.
   3. push denial still in-app.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P09/P09-S07.md`; push branch dan buka PR dengan evidence.

**Target akhir:** push diterima HP staging dan in-app tersedia. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P09-S07-A | push diterima HP staging dan in-app tersedia |
| P09-S07-B | push denied, stale reminder dan offline recovery |
| P09-S07-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** physical device evidence; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


**Phase gate:** all P09 tasks accepted; relevant regression suite passes; update milestone summary with evidence and remaining nonblocking limitations.

### Phase 10 — Dashboard, reports and settings

Dependency: P09. Status: NOT_STARTED.

#### P10-S01 — Dashboard aggregates

**Tujuan:** Dashboard aggregates. Hasil yang harus dapat dibuktikan: dashboard fixture cocok dengan counts sumber.

**Prasyarat dan target file:** `convex/reports.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p10-s01` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Counts all assets, available now, rented, upcoming pickups/returns, overdue, outstanding.
   2. explicit definitions.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P10/P10-S01.md`; push branch dan buka PR dengan evidence.

**Target akhir:** dashboard fixture cocok dengan counts sumber. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P10-S01-A | dashboard fixture cocok dengan counts sumber |
| P10-S01-B | status overlap tidak double count |
| P10-S01-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** aggregate tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P10-S02 — Cashflow report

**Tujuan:** Cashflow report. Hasil yang harus dapat dibuktikan: cash receipt minus refund/expense sesuai ledger.

**Prasyarat dan target file:** `convex/reports.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p10-s02` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Date range by effective timestamps.
   2. receipts, payment refunds, deposit cash, expenses, net cash.
   3. exclude noncash deposit apply.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P10/P10-S02.md`; push branch dan buka PR dengan evidence.

**Target akhir:** cash receipt minus refund/expense sesuai ledger. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P10-S02-A | cash receipt minus refund/expense sesuai ledger |
| P10-S02-B | deposit apply noncash dan WIB boundary benar |
| P10-S02-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** report reconciliation; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P10-S03 — Rental and inventory reports

**Tujuan:** Rental and inventory reports. Hasil yang harus dapat dibuktikan: utilization fixture 2 dari 10 asset-days = 20%.

**Prasyarat dan target file:** `convex/reports.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p10-s03` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Rental counts by status, popular products, utilization with denominator defined as active asset-days.
   2. exclude retired days.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P10/P10-S03.md`; push branch dan buka PR dengan evidence.

**Target akhir:** utilization fixture 2 dari 10 asset-days = 20%. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P10-S03-A | utilization fixture 2 dari 10 asset-days = 20% |
| P10-S03-B | denominator nol dan retired asset-days |
| P10-S03-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** report tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P10-S04 — Export CSV

**Tujuan:** Export CSV. Hasil yang harus dapat dibuktikan: CSV terbuka dengan UTF-8 dan kolom tepat.

**Prasyarat dan target file:** `src/features/reports/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p10-s04` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Escape CSV formula injection, UTF-8, date filters, share native.
   2. avoid PII by default.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P10/P10-S04.md`; push branch dan buka PR dengan evidence.

**Target akhir:** CSV terbuka dengan UTF-8 dan kolom tepat. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P10-S04-A | CSV terbuka dengan UTF-8 dan kolom tepat |
| P10-S04-B | nama diawali =,+,-,@ tidak dieksekusi sebagai formula |
| P10-S04-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** CSV parser tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P10-S05 — Settings

**Tujuan:** Settings. Hasil yang harus dapat dibuktikan: setting valid berlaku booking baru.

**Prasyarat dan target file:** `convex/settings.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p10-s05` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Validate hold, buffer, DP, late fee, reminder hour, horizon.
   2. changes affect future rentals only.
   3. audit.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P10/P10-S05.md`; push branch dan buka PR dengan evidence.

**Target akhir:** setting valid berlaku booking baru. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P10-S05-A | setting valid berlaku booking baru |
| P10-S05-B | invalid range ditolak dan snapshot lama tetap |
| P10-S05-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** settings tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P10-S06 — Dashboard UI

**Tujuan:** Dashboard UI. Hasil yang harus dapat dibuktikan: dashboard drill-down sesuai filter.

**Prasyarat dan target file:** `app/(tabs)/index.tsx`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p10-s06` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Cards with drill-down filters, today agenda, owner tasks, cashflow period selector.
   2. empty state.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P10/P10-S06.md`; push branch dan buka PR dengan evidence.

**Target akhir:** dashboard drill-down sesuai filter. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P10-S06-A | dashboard drill-down sesuai filter |
| P10-S06-B | empty/error/loading tidak tampil sebagai angka nol palsu |
| P10-S06-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** UI tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P10-S07 — Audit UI

**Tujuan:** Audit UI. Hasil yang harus dapat dibuktikan: audit filter dan pagination benar.

**Prasyarat dan target file:** `src/features/settings/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p10-s07` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Entity/action/date filters, paginated sanitized history.
   2. no edit/delete.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P10/P10-S07.md`; push branch dan buka PR dengan evidence.

**Target akhir:** audit filter dan pagination benar. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P10-S07-A | audit filter dan pagination benar |
| P10-S07-B | tidak ada edit/delete endpoint; PII disanitasi |
| P10-S07-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** security and UI tests; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P10-S08 — Report reconciliation

**Tujuan:** Report reconciliation. Hasil yang harus dapat dibuktikan: independent expected ledger cocok dengan report.

**Prasyarat dan target file:** `tests/backend/reports.test.ts`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p10-s08` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Compare fixtures to source ledger.
   2. timezone boundaries and deposit noncash handling.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P10/P10-S08.md`; push branch dan buka PR dengan evidence.

**Target akhir:** independent expected ledger cocok dengan report. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P10-S08-A | independent expected ledger cocok dengan report |
| P10-S08-B | midnight WIB dan reversal lintas periode |
| P10-S08-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** reconciliation report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


**Phase gate:** all P10 tasks accepted; relevant regression suite passes; update milestone summary with evidence and remaining nonblocking limitations.

### Release C — Full production

### Phase 11 — Hardening and acceptance

Dependency: P10. Status: NOT_STARTED.

#### P11-S01 — Security review

**Tujuan:** Security review. Hasil yang harus dapat dibuktikan: owner valid dapat menjalankan semua endpoint sesuai kontrak.

**Prasyarat dan target file:** `docs/runbooks/security.md`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p11-s01` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Enumerate public functions.
   2. verify requireOwner and scoped IDs.
   3. attempt unauthorized access, media access and malformed inputs.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P11/P11-S01.md`; push branch dan buka PR dengan evidence.

**Target akhir:** owner valid dapat menjalankan semua endpoint sesuai kontrak. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P11-S01-A | owner valid dapat menjalankan semua endpoint sesuai kontrak |
| P11-S01-B | anonymous, foreign ID, malformed input dan media abuse ditolak |
| P11-S01-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** endpoint security matrix; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P11-S02 — Regression suite

**Tujuan:** Regression suite. Hasil yang harus dapat dibuktikan: full regression dari clean checkout lulus.

**Prasyarat dan target file:** `tests/backend/, tests/ui/, .maestro/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p11-s02` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Run all tests.
   2. add full owner flow inventory to rental to finance to laundry.
   3. record actual results.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P11/P11-S02.md`; push branch dan buka PR dengan evidence.

**Target akhir:** full regression dari clean checkout lulus. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P11-S02-A | full regression dari clean checkout lulus |
| P11-S02-B | negative controls membuktikan assertion mendeteksi bug |
| P11-S02-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** CI artifacts; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P11-S03 — Concurrency and network

**Tujuan:** Concurrency and network. Hasil yang harus dapat dibuktikan: parallel booking/payment dan retry sukses aman.

**Prasyarat dan target file:** `tests/backend/, .maestro/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p11-s03` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Parallel booking/payment, timeout after commit, offline reconnect, stale revision.
   2. no duplicate effects.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P11/P11-S03.md`; push branch dan buka PR dengan evidence.

**Target akhir:** parallel booking/payment dan retry sukses aman. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P11-S03-A | parallel booking/payment dan retry sukses aman |
| P11-S03-B | timeout setelah commit dan stale revision tidak duplikat |
| P11-S03-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** staging concurrency report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P11-S04 — Performance

**Tujuan:** Performance. Hasil yang harus dapat dibuktikan: 5k aset dan 100 rental/hari synthetic memenuhi p95 target.

**Prasyarat dan target file:** `docs/runbooks/performance.md`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p11-s04` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Synthetic 5k assets/100 rentals per day.
   2. measure list and booking latency.
   3. target p95 <2s on agreed network, investigate failures.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P11/P11-S04.md`; push branch dan buka PR dengan evidence.

**Target akhir:** 5k aset dan 100 rental/hari synthetic memenuhi p95 target. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P11-S04-A | 5k aset dan 100 rental/hari synthetic memenuhi p95 target |
| P11-S04-B | laporkan p95 gagal tanpa mengubah threshold diam-diam |
| P11-S04-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** raw timings and environment; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P11-S05 — Android compatibility

**Tujuan:** Android compatibility. Hasil yang harus dapat dibuktikan: low/mid Android menjalankan critical flow.

**Prasyarat dan target file:** `docs/runbooks/device-matrix.md`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p11-s05` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Test low/mid device, camera, push, keyboard, back navigation, font scale, background/resume.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P11/P11-S05.md`; push branch dan buka PR dengan evidence.

**Target akhir:** low/mid Android menjalankan critical flow. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P11-S05-A | low/mid Android menjalankan critical flow |
| P11-S05-B | permission denied, rotation, background, font scaling |
| P11-S05-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** device matrix; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P11-S06 — Backup restore

**Tujuan:** Backup restore. Hasil yang harus dapat dibuktikan: backup synthetic dipulihkan ke isolated deployment.

**Prasyarat dan target file:** `docs/runbooks/recovery.md`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p11-s06` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Verify plan export/backup support.
   2. restore synthetic staging copy, reconcile counts and ledger.
   3. document RPO/RTO measured.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P11/P11-S06.md`; push branch dan buka PR dengan evidence.

**Target akhir:** backup synthetic dipulihkan ke isolated deployment. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P11-S06-A | backup synthetic dipulihkan ke isolated deployment |
| P11-S06-B | restore gagal tidak menyentuh prod |
| P11-S06-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** counts, balances, measured RPO/RTO; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P11-S07 — Migration rehearsal

**Tujuan:** Migration rehearsal. Hasil yang harus dapat dibuktikan: old client dan new client kompatibel saat migration.

**Prasyarat dan target file:** `docs/runbooks/migrations.md`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p11-s07` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Expand/backfill/verify/contract on staging.
   2. no destructive change without backup.
   3. test old client compatibility.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P11/P11-S07.md`; push branch dan buka PR dengan evidence.

**Target akhir:** old client dan new client kompatibel saat migration. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P11-S07-A | old client dan new client kompatibel saat migration |
| P11-S07-B | backfill interrupted dapat dilanjutkan tanpa duplicate |
| P11-S07-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** migration rehearsal report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P11-S08 — Client UAT

**Tujuan:** Client UAT. Hasil yang harus dapat dibuktikan: owner menyelesaikan UAT dengan data synthetic.

**Prasyarat dan target file:** `docs/uat.md`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p11-s08` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Owner runs actual business scenarios on staging APK.
   2. record expected/actual, defects and approval.
   3. validate policy defaults.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P11/P11-S08.md`; push branch dan buka PR dengan evidence.

**Target akhir:** owner menyelesaikan UAT dengan data synthetic. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P11-S08-A | owner menyelesaikan UAT dengan data synthetic |
| P11-S08-B | defect blocker menghentikan approval |
| P11-S08-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** signed UAT report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P11-S09 — Release candidate gate

**Tujuan:** Release candidate gate. Hasil yang harus dapat dibuktikan: RC SHA, CI, EAS build dan UAT cocok.

**Prasyarat dan target file:** `docs/releases/rc.md`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p11-s09` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. No critical/high release blockers.
   2. CI green, owner acceptance, recovery and monitoring evidence.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P11/P11-S09.md`; push branch dan buka PR dengan evidence.

**Target akhir:** RC SHA, CI, EAS build dan UAT cocok. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P11-S09-A | RC SHA, CI, EAS build dan UAT cocok |
| P11-S09-B | missing evidence atau high blocker menahan release |
| P11-S09-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** release manifest; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


**Phase gate:** all P11 tasks accepted; relevant regression suite passes; update milestone summary with evidence and remaining nonblocking limitations.

### Phase 12 — Production and handover

Dependency: P11. Status: NOT_STARTED.

#### P12-S01 — Production credentials

**Tujuan:** Production credentials. Hasil yang harus dapat dibuktikan: owner account dan MFA diverifikasi.

**Prasyarat dan target file:** `docs/runbooks/release.md`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p12-s01` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Client owns accounts, MFA, least privilege, production owner bootstrap.
   2. verify secrets and billing limits.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P12/P12-S01.md`; push branch dan buka PR dengan evidence.

**Target akhir:** owner account dan MFA diverifikasi. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P12-S01-A | owner account dan MFA diverifikasi |
| P12-S01-B | secret tidak berada di repo/app/log |
| P12-S01-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** access checklist; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P12-S02 — Deploy backend

**Tujuan:** Deploy backend. Hasil yang harus dapat dibuktikan: approved SHA deploy ke prod dan smoke read sukses.

**Prasyarat dan target file:** `convex/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p12-s02` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Approved CI deploy using production deploy key.
   2. schema migration and smoke.
   3. no dev seed.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P12/P12-S02.md`; push branch dan buka PR dengan evidence.

**Target akhir:** approved SHA deploy ke prod dan smoke read sukses. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P12-S02-A | approved SHA deploy ke prod dan smoke read sukses |
| P12-S02-B | migration failure menghentikan build/distribution |
| P12-S02-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** deployment ID and approval; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P12-S03 — Import opening stock

**Tujuan:** Import opening stock. Hasil yang harus dapat dibuktikan: dry run dan import counts cocok.

**Prasyarat dan target file:** `docs/runbooks/import.md`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p12-s03` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Owner-approved CSV mapping, dry run, validate unique SKU and counts.
   2. idempotent batches.
   3. reconcile totals.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P12/P12-S03.md`; push branch dan buka PR dengan evidence.

**Target akhir:** dry run dan import counts cocok. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P12-S03-A | dry run dan import counts cocok |
| P12-S03-B | duplicate SKU, invalid row dan replay aman |
| P12-S03-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** import reconciliation; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P12-S04 — Build signed Android

**Tujuan:** Build signed Android. Hasil yang harus dapat dibuktikan: signed artifact package ID dan version benar.

**Prasyarat dan target file:** `eas.json`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p12-s04` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. pnpm exec eas build --profile production --platform android.
   2. AAB for Play or approved signed APK profile for direct distribution.
   3. verify package ID and signing ownership.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P12/P12-S04.md`; push branch dan buka PR dengan evidence.

**Target akhir:** signed artifact package ID dan version benar. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P12-S04-A | signed artifact package ID dan version benar |
| P12-S04-B | wrong environment/signing identity ditolak |
| P12-S04-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** artifact checksum and build ID; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P12-S05 — Production smoke

**Tujuan:** Production smoke. Hasil yang harus dapat dibuktikan: owner login dan controlled smoke sukses.

**Prasyarat dan target file:** `docs/releases/v1.0.0.md`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p12-s05` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Login, read inventory, controlled test transaction with audited cleanup/correction, reminder, Sentry.
   2. no synthetic data left unlabelled.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P12/P12-S05.md`; push branch dan buka PR dengan evidence.

**Target akhir:** owner login dan controlled smoke sukses. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P12-S05-A | owner login dan controlled smoke sukses |
| P12-S05-B | failure menghentikan rollout dan memicu incident |
| P12-S05-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** smoke report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P12-S06 — Handover

**Tujuan:** Handover. Hasil yang harus dapat dibuktikan: owner dapat login, membaca manual dan recovery contacts.

**Prasyarat dan target file:** `README.md, docs/runbooks/`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p12-s06` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Owner manual, recovery, incident contacts, account ownership, maintenance terms.
   2. tag v1.0.0 after approval.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P12/P12-S06.md`; push branch dan buka PR dengan evidence.

**Target akhir:** owner dapat login, membaca manual dan recovery contacts. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P12-S06-A | owner dapat login, membaca manual dan recovery contacts |
| P12-S06-B | akses developer tidak menjadi satu-satunya akses |
| P12-S06-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** handover acceptance; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


#### P12-S07 — Post-release verification

**Tujuan:** Post-release verification. Hasil yang harus dapat dibuktikan: monitoring, ledger dan backup sehat.

**Prasyarat dan target file:** `docs/logbook/P12`.`; step sebelumnya dan kontrak bagian 1–7. Gunakan fixture synthetic, bukan data client. Bila file target belum ada, buat hanya file yang diperlukan dan tambahkan test pada suite terkait.

**Cara membangun (urutan eksekusi):**

1. Baca kontrak domain/schema/API terkait, cek `git status`, buat branch `feat/p12-s07` dan catat baseline SHA. Identifikasi entry point dan test yang akan berubah.
2. Implementasikan perubahan berikut secara berurutan:
   1. Review error and job failures, cashflow reconciliation, backup schedule.
   2. rollback via compatible prior build/backend fix, never blindly revert schema.
3. Untuk perubahan data, validasi input dan owner di server, gunakan mutation atomik untuk perubahan terkait, dan pertahankan snapshot/audit sesuai kontrak. Untuk UI, gunakan generated API dan tangani loading, error, empty, serta retry; jangan menggandakan business logic di client. Untuk konfigurasi, simpan hanya nilai nonsecret dan validasi environment.
4. Buat assertion untuk skenario positif dan negatif di bawah sebelum menutup task; gunakan clock/fixture deterministik bila relevan. Untuk pekerjaan manual, buat checklist yang menyimpan output aktual, bukan test palsu.
5. Review diff terhadap scope; jalankan verifikasi lokal; update `docs/logbook/P12/P12-S07.md`; push branch dan buka PR dengan evidence.

**Target akhir:** monitoring, ledger dan backup sehat. Tidak ada perubahan di luar scope; hasil dapat direproduksi dari commit dan fixture yang tercatat.

**Verifikasi / acceptance criteria:**

| ID | Skenario dan hasil wajib |
|---|---|
| P12-S07-A | monitoring, ledger dan backup sehat |
| P12-S07-B | incident memicu runbook dan rollback compatible |
| P12-S07-C | Regression: `pnpm lint && pnpm typecheck && pnpm test:backend && pnpm test:ui`; seluruh check yang relevan exit 0, tanpa skip baru. |

**Evidence dan gate:** post-release report; simpan lokasi test, actual vs expected, exit code, SHA, PR dan CI run URL. Jika salah satu assertion gagal, status BLOCKED/IN_PROGRESS; jangan merge. Reviewer memeriksa bukti sebelum DONE.


**Phase gate:** all P12 tasks accepted; relevant regression suite passes; update milestone summary with evidence and remaining nonblocking limitations.

## 8A. CI/CD implementation contract — mandatory from P01

### A1. Branch, identity and promotion

Private GitHub repository; `main` protected; short-lived task branches; squash merge after human review. Push on every branch runs CI; pull_request runs CI on merge candidate. No path filters on required workflow. Use concurrency cancellation for obsolete branch CI, never cancel an in-flight deployment. Required checks: `static`, `backend`, `ui`, `security`, `build-web`, and `quality-gate`; add `android-e2e` once P03 starts. Require branch up to date, resolve conversations, disallow force push/delete and bypass where supported. A sole developer cannot independently approve their own PR: arrange a second human reviewer or explicitly document the weaker control and obtain owner approval before release. Never fabricate review. Use GitHub Environments staging and production, with production approval and restricted tags/branches. Verify private repository plan supports protections; lack of support is a blocker, not a reason to silently disable them.

| Event | CI | CD |
|---|---|---|
| Push task branch | Full static/backend/UI/security/web checks | None |
| PR to main | Same checks on merge candidate; native smoke from P03 | None; no deployment secrets in PR |
| Merge main | Re-run full checks on exact merged SHA | Deploy staging backend after P02; staging web export and APK at phase gate |
| Phase gate | Full accumulated regression + phase-specific tests | Approved staging APK, smoke and evidence from P02 onward |
| Release tag v1.x.y | Verify exact approved SHA and staging evidence | Manual production approval, backend deploy, signed EAS build, smoke, controlled distribution |
| Nightly | Full native regression, dependency/security review | No production writes |

P01 is CI bootstrap only: no fake CD before environment exists. P02 enables actual staging CD. Every subsequent phase must have a staging deployment and test evidence, even when native code is unchanged (reuse only a compatible artifact with recorded runtime and SHA; otherwise rebuild). No automatic production deploy on every push.

### A2. Required scripts and configuration

Create `package.json` scripts: `format:check` = `prettier --check .`; `lint` = `expo lint`; `typecheck` = `tsc --noEmit` plus separate Convex tsconfig check; `test:backend` = `vitest run --config vitest.config.ts`; `test:ui` = `jest --ci --runInBand`; `coverage:backend` = backend runner with `--coverage`; `coverage:ui` = UI runner with `--coverage`; `build:web` = `expo export --platform web`; `doctor` = `expo-doctor`. Install matching exact coverage provider for Vitest and JUnit reporters if used. Use `.prettierignore` for generated code, lockfiles and raw artifacts. Configure ESLint no floating promises where compatible, hooks rules, no unused disable directives. Exclude generated files from coverage but include unimported domain files. Vitest edge-runtime + convex-test, Jest jest-expo + RNTL; no shared glob that executes suites twice. Use synthetic environment values for build-only export; never use production keys. Codegen from P02: compare generated API with committed output; if installed CLI requires deployment, run in isolated staging job, not secret-bearing PR. Typecheck committed generated types in PR regardless.

### A3. Workflow skeleton (`.github/workflows/ci.yml`)

Template below is a specification, not a tested workflow. Before committing, resolve every ACTION_SHA placeholder to the verified full 40-character commit of the official action release, pin runner image and record versions. Do not commit placeholders. Use `actionlint` and YAML parser. Configure pnpm via Corepack or exact packageManager; if Corepack absent, install pinned pnpm explicitly. Keep action permissions read-only by default.

```yaml
name: CI
on:
  push:
  pull_request:
    branches: [main]
permissions:
  contents: read
concurrency:
  group: ci-${{ github.workflow }}-${{ github.ref }}-${{ github.event_name }}
  cancel-in-progress: true
jobs:
  checks:
    name: ${{ matrix.check }}
    runs-on: ubuntu-24.04
    timeout-minutes: 20
    strategy:
      fail-fast: false
      matrix:
        check: [static, backend, ui, security, build-web]
    steps:
      - uses: actions/checkout@ACTION_SHA
        with:
          persist-credentials: false
      - uses: actions/setup-node@ACTION_SHA
        with:
          node-version-file: .node-version
      - run: corepack enable
      - run: pnpm install --frozen-lockfile
      - run: pnpm run ci:${{ matrix.check }}
      - uses: actions/upload-artifact@ACTION_SHA
        if: always()
        with:
          name: evidence-${{ matrix.check }}
          path: artifacts/
          if-no-files-found: warn
          retention-days: 14
  quality-gate:
    if: always()
    needs: [checks]
    runs-on: ubuntu-24.04
    steps:
      - env:
          RESULT: ${{ needs.checks.result }}
        run: test "$RESULT" = success
```

Implement `ci:static` as format, lint, typecheck, Expo dependency check and doctor; `ci:backend` and `ci:ui` as coverage runs with JUnit or JSON evidence; `ci:security` as dependency audit, pinned Gitleaks scan and workflow lint; `ci:build-web` as export and nonempty output verification. Use shell `set -euo pipefail` for multi-command scripts and preserve exit codes through tee. Never use `continue-on-error` for required checks. Artifact upload must not turn a failing check green. Ensure report files are produced for tests and validate report count >0. Required check names must match actual GitHub UI names; matrix job aggregate plus quality-gate is authoritative. Add Android job to `needs` when enabled. Test failed, canceled and skipped upstream jobs all block gate. Do not use pull_request_target to execute untrusted branch code. Security scans run with no deploy tokens; review high/critical findings before merge, documented time-limited exception only with human approval for non-exploitable finding; no known exploitable high/critical release blocker.

### A4. Staging and production deployment

Create `.github/workflows/staging.yml` triggered by successful CI workflow_run for push to main only, verify conclusion, event, branch, repository and exact head SHA. Checkout exact SHA (not current main), install frozen lockfile, use environment `staging`, `CONVEX_DEPLOY_KEY` staging only; run `pnpm exec convex deploy` with installed CLI flags verified, then authenticated smoke against staging with synthetic owner. Serialize deploys; reject stale SHA before deployment, record deployed SHA and deployment ID. Never execute PR artifacts or PR scripts in privileged workflow. Build staging APK using `pnpm exec eas build --profile preview --platform android --non-interactive --wait` with staging EXPO_TOKEN; verify actual successful build status and artifact identity, not merely submitted job. Build at phase gate or native changes; backend staging deploy on each accepted merge. Keep app config environment explicit; do not leak secret via EXPO_PUBLIC. Sentry source maps uploaded only from trusted build context. Run smoke, record build ID, SHA, runtime version, package ID, schema version and artifact checksum. Failure blocks promotion; retain prior compatible build, alert owner/developer, log incident. Web export is a test artifact, not public customer portal.

Create `.github/workflows/release.yml` manual dispatch with immutable release SHA/tag, verify ancestor of protected main, successful CI for exact SHA, staging deployment and UAT manifest. Require production environment approval. Separate production Convex deploy key, Expo credentials and Clerk issuer. Preflight backup and migration compatibility; deploy backend first using expand/backfill/contract; run read-only smoke, build signed production artifact, verify signature/package/version, then distribute only after owner approval. Google Play internal testing for pilot; no auto OTA in v1; any EAS Update requires compatible runtime, staging verification and explicit release approval. On failure stop rollout; do not blindly roll back schema or delete data. Record rollback decision, prior build, recovery steps and measured recovery time. Secrets rotation and account ownership in handover. Verify plan limits for EAS builds, GitHub minutes, environment approvals and Convex backup; budget approval before enabling costly jobs.

### A5. Professional testing policy

- Unit: pure date, money, interval, state machine and error mapping; table-driven boundaries and deterministic clock. No snapshot-only assertions for business rules.
- Backend integration: convex-test for mutation/query contracts, auth, audit, ledger, idempotency and rollback. Runtime validation, actual optimistic concurrency, scheduler and component behavior must also be tested on isolated real Convex staging; mock behavior is not proof of cloud behavior.
- UI: RNTL user-visible text/accessibility and interactions; assert disabled submit, error recovery, navigation and payload; mock provider boundary only, not component under test.
- Native E2E: pinned Maestro and Android emulator runner with hardware acceleration or approved device farm. Install staging/test APK; use synthetic owner credentials injected securely on trusted jobs; PR emulator tests use isolated test build/fixture without privileged secrets. Use accessibility IDs, explicit assertions, no arbitrary sleeps; capture screenshots/logs on failure with PII redaction. Physical device required for camera, push, permission and real-world network tests. No claim emulator proves push delivery.
- Coverage: from P03 global lines/statements/functions >=80%, branches >=70%; critical money, date, authorization, reservation and transition modules >=90% lines and >=85% branches, with explicit invariant cases regardless of percentage. P01–P02 baseline recorded and never decreased without approval. Configure per-file thresholds or dedicated critical suite; fail CI on regression. Coverage not substitute for correctness. No `.only`, silent skips, empty suites or assertions that only check truthiness of a mocked success.
- Test data: deterministic seed, unique namespace per run, cleanup only that namespace; no production credentials or real renters. Test-only endpoints never deployed to prod. Concurrent tests use actual independent requests with distinct operation keys; assert database rows and ledger, not only HTTP status. Repeat critical races at least 20 rounds on staging; report latency and failures.
- Flaky tests: retain first failure, diagnose, rerun only for diagnosis; quarantine requires issue, owner and expiry; critical tests cannot be quarantined. Gate remains red for critical failures.

### A6. Cumulative phase gates

| Phase | New required evidence beyond prior suites | Deployment gate |
|---|---|---|
| P01 | Clean install, lint/typecheck negative controls, real backend/UI smoke, security scan, web export | CI active; Android local smoke; CD not yet applicable |
| P02 | Schema fixtures, actual runtime validation, Clerk token and environment isolation, Sentry redaction | Staging deploy and APK smoke |
| P03 | Auth denial matrix, atomic audit, job retry, idempotency, native login shell | Staging native smoke; required android-e2e enabled |
| P04 | SKU uniqueness, media authorization, inventory CRUD, QR physical test | Inventory demo on staging |
| P05 | Date/price boundaries, atomic booking, real concurrent race, calendar E2E | Booking staging gate |
| P06 | Custody transitions, partial return, extension conflict, overdue | Rental staging gate; payment-dependent cases blocked until P07 |
| P07 | Independent ledger reconciliation, duplicate payment/refund, full rental settlement E2E | Finance staging gate |
| P08 | Laundry/repair QC, task dedup, maintenance expense | Maintenance staging gate |
| P09 | Fake-clock reminders, retry and stale revision, real push receipt | Physical device push gate |
| P10 | Dashboard and report reconciliation, CSV injection, WIB boundary | Owner dashboard staging gate |
| P11 | Full regression, security, load, recovery, migration, owner UAT | Release candidate immutable manifest |
| P12 | Production preflight, approved migration, signed artifact, smoke and handover | Manual production promotion |

Each phase close: collect all PR links, merged SHA, CI run URL, coverage report, test counts, failed/skipped counts, staging deployment ID, EAS build ID, actual manual results, known limitations and approval in `docs/logbook/Pxx/summary.md`. P06 may verify payment-dependent logic with synthetic ledger fixtures but must not enable real pickup without finance gate; P07 must re-run full flow. No phase declared complete with missing mandatory evidence. CI/CD config itself is tested using a deliberately failing PR at P01 and a staging deploy failure drill at P02; restore healthy configuration afterward and retain evidence.


## 9. Test matrix and release policy

| ID | Scenario | Expected |
|---|---|---|
| AUTH-01 | Unknown Clerk account calls mutation | Forbidden, no writes |
| INV-01 | Duplicate SKU | One asset only |
| RES-01 | Concurrent overlapping reservation | One succeeds |
| RES-02 | Expired hold | Immediately nonblocking |
| RES-03 | Multi-item conflict | No partial booking |
| RENT-01 | Pickup before DP/QC | Rejected |
| RENT-02 | Partial return | Remaining custody stays active |
| RENT-03 | Extension conflicts future booking | Original unchanged |
| FIN-01 | Retry payment after timeout | One payment |
| FIN-02 | Deposit applied | No second cash receipt |
| FIN-03 | Refund above refundable capacity | Rejected |
| FIN-04 | Expense adjustment | Original retained |
| JOB-01 | Duplicate cron | One logical event |
| JOB-02 | Push ambiguous response | Unknown/reconcile, no exactly-once claim |
| AUD-01 | Mutation rollback | No successful audit row |
| REP-01 | WIB midnight boundary | Correct report period |
| SEC-01 | Unrelated entity ID | Denied |
| REC-01 | Restore staging backup | Counts and balances reconcile |
| AUTH-02 | MFA, revoked session, app lock | Deny access; recovery drill |
| FIN-05 | Cancel/no-show refund zero, partial, full | Ledger and invoice reconcile |
| FIN-06 | Pending transfer | No cash or DP confirmation |
| INV-02 | Stocktake duplicate scan | One observation |
| INV-03 | Oversized photo / orphan cleanup | Reject / delete only orphan |
| RENT-04 | Lost during custody | Block future pickup, audit |
| SEC-02 | Retention due / legal hold | Anonymize only eligible data |
| REP-02 | Daily rollup backdated correction | Independent ledger matches |
| RES-04 | 5k assets / overflow | Bounded read, fail closed |
| UI-01 | PDF share and cancel | Correct amounts, no crash |

CI pada setiap push dan PR mengikuti bagian 8A. Native E2E dimulai dari shell P03 dan diperluas setiap phase; release candidate wajib menjalankan seluruh suite. No test skipped without documented reason and approval. Logbook template: task ID, status, dependency, commands/exit codes, files, actual tests, known limitations, commit, PR, approval. No secret or real renter PII in logs. Release gates require client approval and actual evidence. Owner-only authorization is not a reason to skip security.

## 10. Approved decisions, ADR and remaining gates

ADR-031 (owner approved 15 Dec 2026): singleton without multi-tenancy; persistent queue + Workpool + execution log; pending transfer retained, refund direct owner confirmation; MVP → automation → full production. ADR-032: hold 24h configurable; refund amount owner chooses with mandatory reason; category deposit; late fee Rp50.000 per transaction/calendar day; DP 30%; laundry buffer 1 day; base pricing + manual discount; fitting and factual warning; retention 24 months with legal exceptions; PDF share; Play internal pilot; free tier first, upgrade only with approval. No seasonal pricing or reusable package catalog in scope. Preserve all v3.0 invariants unless new approved ADR.

### Delivery order and estimates
Execute existing stable task IDs P01–P07 plus added steps, then MVP gate P07-S12; P08–P10 automation/reporting; P11–P12 final hardening/handover. P11 recovery/security tests and P12 pilot distribution subset are prerequisites of P07-S12, repeated at final release. Estimates for one developer with agent: P01 3–5 days; P02 5–8; P03 5–8; P04 8–12; P05 7–12; P06 6–10; P07 including MVP gate 12–20; P08 4–7; P09 4–7; P10 4–7; P11 5–10; P12 3–5. Planning estimates only; add 20% contingency. MVP is not permission to defer security or recovery.

### Cost and risk register
| Service | Cost model / gate |
|---|---|
| Convex | free allowance if eligible; monitor reads/writes/storage/actions/backup and staging; paid backup or export strategy requires approval |
| Clerk | free allowance if eligible; verify MFA and recovery plan support |
| EAS | free build quota if eligible; track build minutes and queue; approval before paid tier |
| Sentry | free allowance if eligible; sample traces, no PII or replay |
| GitHub | verify private repo branch protection, Actions minutes and environment approval; if unavailable block or approved equivalent |
| Google Play | verify registration fee and account/testing requirements before pilot |

Monthly target Rp0 for recurring cloud only if actual usage fits all plans; no guarantee. Record current official prices, USD/IDR conversion, taxes, one-time Play fee and projected monthly usage before owner approves pilot. No paid upgrade automatically.

| Risk | Control / evidence |
|---|---|
| Offline writes | Accepted online-first limitation: show offline banner, disable writes, retain unsent form in memory; reconcile request key after reconnect; no silent queue of financial writes |
| Lost phone | MFA, revoke sessions/device tokens, emergency recovery drill |
| Privacy / UU PDP 27/2022 | Notice, purpose limitation, consent for optional measurements, retention and access/correction requests; assess legal exceptions and breach response with owner/legal adviser; no claim of legal certification |
| Convex read limits | bounded indexed queries, rollup, 5k asset load test; fail closed |
| Double booking / financial drift | atomic mutation, real races, independent reconciliation |
| Vendor quota / plan | monitor usage; approval before upgrade; stop pilot if mandatory controls unavailable |
| Update mismatch | Play internal pilot, signed AAB, runtime compatibility, no unapproved OTA |

References for verification: https://docs.expo.dev/ ; https://docs.convex.dev/ ; https://clerk.com/docs ; https://docs.sentry.io/platforms/react-native/ ; https://docs.github.com/actions ; https://docs.maestro.dev/ ; https://support.google.com/googleplay/android-developer/ . Exact dependency versions and current prices not independently verified in this revision; P01-S00 is blocking. No implementation or tests executed. Technical defaults (rate limits, media limits, app lock timeout, retention job batch) are proposed engineering choices; validate in staging. Legal exceptions and actual category deposit values must be configured by owner before pilot.


---

## 11. GitHub Milestones, Issue Breakdown & Closure Governance

> **Status: REQUIRED PLAN / NOT YET CREATED IN GITHUB.** Repository target `yan-ulc/soena_management`. GitHub connector read succeeded, write attempts returned HTTP 403. This section is a specification, **not evidence** that milestones, issues, CI, branch rules or Project board already exist. Bootstrap artifact can be generated from the blueprint after write access is available. Do not claim completion before checking the GitHub UI/API.

### 11.1 Hierarki dan cardinality (mandatory)

- **12 GitHub milestones:** `P01`–`P12`, one per execution phase in section 8; each milestone contains the issues from its phase only.
- **116 implementation issues:** one-to-one with the 116 `#### PXX-SYY[optional suffix]` task headings in section 8. Preserve IDs and task boundaries. `P01-S06A` is a separate issue; do not collapse into `P01-S06`.
- **12 independent verification issues:** exactly one `PXX-GATE` within each milestone. Total target: **128 issues**; initial state OPEN, all gates OPEN.
- **One GitHub Pull Request per task unless a justified ADR permits otherwise.** Use `feat/PXX-SYY-short-slug`, `fix/PXX-SYY-short-slug` or `chore/PXX-SYY-short-slug`; PR title starts with `[PXX-SYY]` and uses `Closes #<implementation issue number>` only after acceptance criteria pass.
- **Canonical ordering:** implementation issues → review/test evidence → close implementation issues → evaluate `PXX-GATE` → close gate issue → close GitHub milestone. GitHub progress percentages by themselves **do not** certify acceptance.
- **GitHub Issues are tracking artifacts, not substitutes for this blueprint.** When a task changes, modify `blueprint.md` and the corresponding issue via approved ADR/PR, and update any affected test cases or dependencies. Issues must never silently contradict the blueprint.

### 11.2 Milestone identifiers, deliverables dan aturan mulai

| Milestone | Release | Task issues | Verification issue | Milestone exit result |
|---|---|---:|---|---|
| `P01` — Toolchain and dependency installation | MVP | 9 | `P01-GATE` | Verified, reproducible toolchain; true CI bootstrap with negative controls; no unverified versions. |
| `P02` — Full schema and cloud foundation | MVP | 12 | `P02-GATE` | Separated dev/staging/prod, complete validated schema, owner bootstrap, provider wiring and staging smoke. |
| `P03` — Owner security and shared infrastructure | MVP | 11 | `P03-GATE` | Owner authorization/MFA, rate limits, audit, idempotency, security and job foundations checked. |
| `P04` — Inventory and renter records | MVP | 12 | `P04-GATE` | Inventory, photos, renter records, fitting, warning notes and stocktake pass domain/UI tests. |
| `P05` — Calendar, reservation and pricing | MVP | 11 | `P05-GATE` | Availability, booking 24h hold, conflicts, cancellation/no-show and racing reservations proven. |
| `P06` — Rental lifecycle and returns | MVP | 11 | `P06-GATE` | Pickup, return, inspection, extension, lost asset and custody reconciliation proven. |
| `P07` — Finance, fines and expenses | MVP | 12 | `P07-GATE` | DP, pending transfers, deposits, fines/refunds, immutable ledger, PDF and MVP readiness gate proven. |
| `P08` — Owner to-do and garment maintenance | AUTOMATION | 7 | `P08-GATE` | Owner task + garment maintenance workflows and audit/dedup tested. |
| `P09` — Owner notifications and automation | AUTOMATION | 7 | `P09-GATE` | Notifications/reminders, device token safety, retries and observability checked. |
| `P10` — Dashboard, reports and settings | AUTOMATION | 8 | `P10-GATE` | Bounded aggregates, cashflow reports, settings and large-dataset checks verified. |
| `P11` — Hardening and acceptance | PRODUCTION | 9 | `P11-GATE` | Full regression/security/performance/privacy, recovery drill and owner UAT approved. |
| `P12` — Production and handover | PRODUCTION | 7 | `P12-GATE` | Production release signed, monitored and handover/rollback practiced with approval. |

**Entry rule:** `P01-S00` is the first blocking issue, followed by `P01-S06A` as the CI bootstrap required before feature merges. Later phases cannot enter READY until all predecessor milestone gates required for their infrastructure have closed. A task can be prepared while its predecessor is underway, but must not be merged against unimplemented APIs/schema. A phase can overlap nonblocking planning/documentation, not its unverified dependencies.

**Release gates:** Release A (P01–P07) requires **additional MVP release acceptance**: independent finance reconciliation, live staging reservation race test (≥20 rounds), backup/restore evidence, full auth/privacy review, Android E2E and owner pilot UAT via Google Play internal testing. P07-GATE must link to these artifacts or remain OPEN. Release B (P08–P10) requires actual reminder/worker runs, idempotent processing and no regression of Release A. Release C (P11–P12) requires production readiness with signed build, rollback, recovery runbooks and documented owner sign-off. Closing a phase gate does not override a failed release gate.

### 11.3 Issue content contract (all 116 implementation issues)

Every implementation issue **MUST** contain the following populated fields; copy the corresponding **full section 8 step**, not a one-line summary. The test plan must be specific to that task, not generic boilerplate:

1. **Issue ID and phase milestone:** `[PXX-SYY] <exact task title>`, milestone `PXX`, release label; initial status OPEN / Backlog.
2. **Tujuan / why:** business outcome and scope of the feature/infrastructure change; explicitly state what is intentionally out of scope.
3. **Prasyarat & dependencies:** reference prior task IDs and, once created, GitHub `#issue` links; note schemas/modules/tools that must exist. Distinguish hard blockers from soft coordination.
4. **Implementation specification:** exact target files, interfaces/validators, transaction boundaries, step-by-step instructions, error codes, and relevant contract sections 1–7 and 8A.
5. **Target akhir:** observable state/behavior and data invariant; include UI/API observable results when applicable.
6. **Positive / negative / edge / regression tests:** list test fixtures and expected assertions; include real staging/Android/CI evidence when required by the phase. Never count a skipped, mocked or unrun test as successful.
7. **Security/privacy/financial impact:** inspect authorization, PII, idempotency, audit, race conditions, money/date logic, rollback and sensitive logs where applicable.
8. **Definition of Done checklist:** implementation, tests, coverage, docs, structured logbook, PR review, exact commit SHA, passing CI job URLs, attached actual-versus-expected result, and no open blocking findings.
9. **Reviewer sign-off:** reviewer name/handle, review time, unresolved observations, link to QA artifact; for a solo developer an explicit self-review checklist plus owner sign-off for irreversible releases, never misrepresent independent review.

**Standard implementation issue template:**

```md
<!-- soena-task-id: PXX-SYY -->
# [PXX-SYY] <task title>
Milestone: PXX | Release: MVP/Automation/Production | Status: OPEN

## Objective / business justification
## Dependencies (task IDs and GitHub issue links)
## Scope and target files
## Implementation steps (numbered, specific; reference blueprint section 8)
## Expected outcome and invariants
## Positive, negative, boundary, concurrency, regression cases
## Security / privacy / rollback impact
## Acceptance checklist
- [ ] Implementation meets blueprint contract and appropriate ADRs
- [ ] Tests executed (command, exit code, actual result recorded)
- [ ] Required CI for reviewed SHA PASS; skipped/failed/cancelled block closure
- [ ] docs/logbook/PXX/PXX-SYY.md complete, with evidence
- [ ] PR reviewed/approved and link attached
- [ ] No unresolved security/data-integrity blocker
## Evidence (PR, SHA, CI URL, test artifact, staging URL)
## Final verification result (PASS/FAIL/BLOCKED, reviewer, timestamp)
```

### 11.4 Verification issue contract (exactly one per milestone)

Title: `[PXX-GATE] Independent phase verification & milestone closure`. Labels `type: verification`, `quality-gate`, `release: ...`, `phase: pxx`; include it in the **same milestone**. Keep it OPEN until all relevant evidence exists. This is NOT an automatically passing checkbox issue.

**Mandatory gate checklist:**

- [ ] All **PXX-SYY** implementation issues for this phase are CLOSED and link to merged PR(s).
- [ ] Each closed issue has nonfabricated acceptance evidence, a logbook, exact SHA and successful phase-relevant test report.
- [ ] No stale issue (`blocked`, failing CI, rejected review, stale revision, missing fixture) has been overlooked.
- [ ] Aggregate `quality-gate` CI passed on exact final merged SHA. Any failed/cancelled/skipped mandatory check = BLOCKED. Avoid `continue-on-error` on required jobs.
- [ ] Relevant unit, backend, integration, component, native E2E, concurrency and security tests have actual outputs; if a category is N/A, include a written justification referencing phase scope.
- [ ] Real staging deployment and smoke test passed when the phase requires backend/mobile staging. Credentials remain environment-scoped.
- [ ] New features have negative cases, boundary cases, regression evidence and security/privacy review. No unhandled critical/high finding.
- [ ] Database migrations, backup/restore, reconciliation, performance and recovery runbooks tested when phase touches relevant invariants.
- [ ] `blueprint.md`, `README.md`, `AGENTS.md`, ADRs, test matrix and phase logbook reflect the implementation, with conflicts resolved.
- [ ] Phase deliverables listed in section 11.2 meet measurable outcomes; release-specific acceptance performed if the phase finishes a release.
- [ ] Reviewer records PASS, review date, reviewed SHA and evidence URLs, plus owner approval when required.
- [ ] `PXX-GATE` closed **after** verification; GitHub milestone closed last.

**If verification fails:** keep gate OPEN, create a `type: bug` or `type: test` remediation issue within the same milestone, link it as a blocker, add regression test, and rerun the full relevant gate. Do not delete failed artifacts or hide a failing check by changing coverage threshold. Reopen gate/milestone if a post-closure critical regression invalidates acceptance.

### 11.5 CI/CD policy tied to issue and milestone closure

| Lifecycle | Required controls | Who may declare done |
|---|---|---|
| First repository bootstrap | Documentation/manifest structural tests, required check actually executes and has a negative control; do not pretend app tests exist. | P01 bootstrap reviewer |
| P01 app scaffold and dependencies | Frozen install, formatting/lint, strict TS, genuine unit/backend/UI fixtures and build checks added incrementally, with an explicit blocking issue for any absent check. | PR reviewer after actual pass |
| Every PR after P01 | Required `quality-gate`, branch protection, exact dependency pins, tests relevant to changed scope, secret/dependency scanning, reviewer checks. | PR reviewer |
| P02+ main/staging | Deploy exact reviewed SHA to isolated staging; smoke auth, schema and critical mutations; prove failure path. No production credentials in PR jobs. | Phase gate reviewer |
| Critical inventory/reservation/finance changes | Indexed bounded queries, OCC/race tests (≥20 staging rounds for reservation), ledger reconciliation, no real customer fixtures, security authorization test. | Phase gate reviewer |
| Release A MVP | Android native E2E/UAT, PDF/share-sheet real-device checks, financial reconciliation, backup/restore and owner approval. | Owner and gate reviewer |
| Release B automation | Notification/device-token lifecycle, Workpool retry/dedup, replay/idempotency, observability, regression of MVP. | Owner and gate reviewer |
| Release C production | Signed Play artifact, version/runtime policy, recovery drill, full regression, privacy review, staged rollout and rollback approval. | Owner and release approver |

The CI framework exists in blueprint §8A. A phase verification issue must link to a specific successful workflow run and list the actual jobs executed. A required job that did not execute cannot be represented as PASS. The GitHub repository admin must actually enable branch ruleset, required checks, and environment protection; neither blueprint prose nor a ZIP enforces these rules.

### 11.6 GitHub labels, project board and dependency handling

**Required labels** (create once, avoid unnecessary duplicates):

- Type: `type: implementation`, `type: verification`, `type: bug`, `type: test`, `type: docs`.
- Phase: `phase: p01` ... `phase: p12`.
- Release: `release: mvp`, `release: automation`, `release: production`.
- Priority: `priority: critical`, `priority: high`, `priority: medium`, `priority: low`.
- Domain: `backend`, `frontend`, `database`, `security`, `devops`, `inventory`, `rental`, `finance`, `reporting`, `notification`.
- Status/quality: `blocked`, `needs-review`, `needs-verification`, `quality-gate`, `regression`, `technical-debt`.

**Project board proposal:** `Backlog → Ready → In Progress → Review → Verification → Done`, with custom fields Phase, Release, Priority, Blocked By and Evidence/PR. GitHub Projects status is a *view*; GitHub Issues are the canonical open/closed records. Do not falsely claim a board was configured if Projects write access is unavailable.

**Dependency rules:** cite immutable task IDs `PXX-SYY` first, GitHub issue links second. A task is `blocked` if its required schema, API or quality gate predecessor is not completed. Critical path: `P01-S00` → version pin/scaffold → working CI (`P01-S06A`) → schema/Auth P02 → core security P03 → inventory P04 → reservation P05 → rental P06 → finance/MVP P07. Other dependency edges are defined by each task prerequisites in section 8. No automated ordering based solely on issue number.

### 11.7 Data mapping dan otomatisasi pembuatan issue

The canonical generator should parse the **116 `#### PXX-SYY` headings in section 8 only** and create a **deterministic, reviewable manifest**. Never parse section 11 examples as extra tasks. Source issue bodies must include full step-specific instructions/acceptance criteria; automatic summaries alone are insufficient. The manifest must preserve task IDs, milestone mapping, release, labels, prerequisites, tests and gate checklist.

1. Run a structural audit on blueprint task IDs: exactly 12 distinct phases, exactly 116 unique implementation IDs, exactly one gate per phase, all referenced task IDs resolve; any new/removal step requires a versioned approved change and re-generated count.
2. Render a dry-run table of milestones, issue IDs, titles, labels, dependencies and expected API operations. Review for accidental duplicates, mismapped release, truncated issue bodies and task title drift.
3. Create labels and milestones with stable exact names `PXX — <phase title>`; link milestone to the appropriate release grouping.
4. Create one implementation issue per task, using `<!-- soena-task-id: PXX-SYY -->` in issue body for upsert/idempotent identification. Assign its milestone and phase/release labels.
5. Create `PXX-GATE` issue only after identifying all implementation issues for that phase; include the actual GitHub issue hyperlinks and dependency checklist.
6. Perform a **read-after-write audit**: 12 milestones, 116 implementation issues, 12 gate issues, no duplicate task IDs, every issue assigned the intended milestone, all OPEN; check bodies retain objective/implementation/verification/evidence.
7. Record the exact audit counts, issue URLs, actor, time and failures in `docs/logbook/github-bootstrap.md`. Never mark import successful if the API denied writes. Re-running importer must avoid duplicates and repair missing/misassigned items only after review.
8. GitHub CLI fallback (authorized user identity): `gh auth login`, validate repo permissions, preview manifest, then execute reviewed `tools/github_bootstrap.py --dry-run` and `--apply --repo yan-ulc/soena_management`; do not put PATs in code, issues, logs or ChatGPT.

**Important:** GitHub issue milestones are not auto-closed by GitHub simply because all issues close. A separate phase-gate verifier and human milestone closure are mandatory. Optional automation may propose closure but must NOT automatically certify test evidence or approve releases.

### 11.8 Detailed milestone → issue mapping (one issue per task)

The following table assigns every existing section 8 task to a milestone. Its task-specific **implementation, positive/negative/regression testing, target files and evidence** remain in the corresponding complete step in section 8 and must be transferred without omission into the issue. Gate-specific criteria appear below each milestone.

#### P01 milestone — Toolchain and dependency installation

**Implementation issues: 9. Gate: `P01-GATE`. Release: MVP.**

| Issue ID | GitHub issue title | Detailed implementation/verification source |
|---|---|---|
| `P01-S00` | Blocking compatibility verification | §8 → `P01-S00`; source code, tests and evidence per step |
| `P01-S01` | Install Windows tools | §8 → `P01-S01`; source code, tests and evidence per step |
| `P01-S02` | Create emulator | §8 → `P01-S02`; source code, tests and evidence per step |
| `P01-S03` | Scaffold Expo | §8 → `P01-S03`; source code, tests and evidence per step |
| `P01-S04` | Install dependencies | §8 → `P01-S04`; source code, tests and evidence per step |
| `P01-S05` | Configure scripts and strict TS | §8 → `P01-S05`; source code, tests and evidence per step |
| `P01-S06` | Configure tests | §8 → `P01-S06`; source code, tests and evidence per step |
| `P01-S06A` | Bootstrap GitHub CI before first feature merge | §8 → `P01-S06A`; source code, tests and evidence per step |
| `P01-S07` | Verify reproducibility | §8 → `P01-S07`; source code, tests and evidence per step |

**`P01-GATE` phase-specific verification:** Release version references/compatibility matrix, all frozen installs and negative controls, CI required check genuinely running, reproducible Android emulator boot.

**Issue closure:** each `P01-S...` task requires its own PASS evidence; only after every task issue closes may `P01-GATE` evaluate the phase aggregate against §11.4 and §11.5. The milestone must remain OPEN until `P01-GATE` also closes.

#### P02 milestone — Full schema and cloud foundation

**Implementation issues: 12. Gate: `P02-GATE`. Release: MVP.**

| Issue ID | GitHub issue title | Detailed implementation/verification source |
|---|---|---|
| `P02-S01` | Create isolated service environments | §8 → `P02-S01`; source code, tests and evidence per step |
| `P02-S02` | Environment configuration | §8 → `P02-S02`; source code, tests and evidence per step |
| `P02-S03` | Initialize Convex | §8 → `P02-S03`; source code, tests and evidence per step |
| `P02-S04` | Define validators and all tables | §8 → `P02-S04`; source code, tests and evidence per step |
| `P02-S05` | Schema fixture suite | §8 → `P02-S05`; source code, tests and evidence per step |
| `P02-S06` | Configure Clerk JWT | §8 → `P02-S06`; source code, tests and evidence per step |
| `P02-S07` | Root providers | §8 → `P02-S07`; source code, tests and evidence per step |
| `P02-S08` | Bootstrap owner | §8 → `P02-S08`; source code, tests and evidence per step |
| `P02-S09` | Configure Sentry | §8 → `P02-S09`; source code, tests and evidence per step |
| `P02-S10` | Configure CI | §8 → `P02-S10`; source code, tests and evidence per step |
| `P02-S11` | Configure EAS | §8 → `P02-S11`; source code, tests and evidence per step |
| `P02-S12` | Verify environment isolation | §8 → `P02-S12`; source code, tests and evidence per step |

**`P02-GATE` phase-specific verification:** Convex schema fields/indexes codegen, owner JWT denial cases, separate environments, secrets isolation, deployment and smoke tests.

**Issue closure:** each `P02-S...` task requires its own PASS evidence; only after every task issue closes may `P02-GATE` evaluate the phase aggregate against §11.4 and §11.5. The milestone must remain OPEN until `P02-GATE` also closes.

#### P03 milestone — Owner security and shared infrastructure

**Implementation issues: 11. Gate: `P03-GATE`. Release: MVP.**

| Issue ID | GitHub issue title | Detailed implementation/verification source |
|---|---|---|
| `P03-S01` | Implement requireOwner | §8 → `P03-S01`; source code, tests and evidence per step |
| `P03-S02` | Implement domain errors | §8 → `P03-S02`; source code, tests and evidence per step |
| `P03-S03` | Implement date and money helpers | §8 → `P03-S03`; source code, tests and evidence per step |
| `P03-S04` | Implement idempotency | §8 → `P03-S04`; source code, tests and evidence per step |
| `P03-S05` | Implement audit | §8 → `P03-S05`; source code, tests and evidence per step |
| `P03-S06` | Implement outbox | §8 → `P03-S06`; source code, tests and evidence per step |
| `P03-S07` | Implement job retry | §8 → `P03-S07`; source code, tests and evidence per step |
| `P03-S08` | Implement design tokens | §8 → `P03-S08`; source code, tests and evidence per step |
| `P03-S09` | Build shared UI | §8 → `P03-S09`; source code, tests and evidence per step |
| `P03-S10` | Build owner shell | §8 → `P03-S10`; source code, tests and evidence per step |
| `P03-S11` | MFA, app lock dan recovery | §8 → `P03-S11`; source code, tests and evidence per step |

**`P03-GATE` phase-specific verification:** Unknown Clerk subject denied, MFA enabled, app lock/device revoke, idempotency/audit in same mutation, scheduler retry/dedup negative tests.

**Issue closure:** each `P03-S...` task requires its own PASS evidence; only after every task issue closes may `P03-GATE` evaluate the phase aggregate against §11.4 and §11.5. The milestone must remain OPEN until `P03-GATE` also closes.

#### P04 milestone — Inventory and renter records

**Implementation issues: 12. Gate: `P04-GATE`. Release: MVP.**

| Issue ID | GitHub issue title | Detailed implementation/verification source |
|---|---|---|
| `P04-S01` | Category CRUD | §8 → `P04-S01`; source code, tests and evidence per step |
| `P04-S02` | Product CRUD | §8 → `P04-S02`; source code, tests and evidence per step |
| `P04-S03` | Variant CRUD | §8 → `P04-S03`; source code, tests and evidence per step |
| `P04-S04` | Physical asset CRUD | §8 → `P04-S04`; source code, tests and evidence per step |
| `P04-S05` | Media upload | §8 → `P04-S05`; source code, tests and evidence per step |
| `P04-S06` | QR generation and scanner | §8 → `P04-S06`; source code, tests and evidence per step |
| `P04-S07` | Stock filters and counts | §8 → `P04-S07`; source code, tests and evidence per step |
| `P04-S08` | Stock history and retirement | §8 → `P04-S08`; source code, tests and evidence per step |
| `P04-S09` | Inventory screens | §8 → `P04-S09`; source code, tests and evidence per step |
| `P04-S10` | Renter records | §8 → `P04-S10`; source code, tests and evidence per step |
| `P04-S11` | Renter screens | §8 → `P04-S11`; source code, tests and evidence per step |
| `P04-S12` | Media, fitting, stocktake dan privasi | §8 → `P04-S12`; source code, tests and evidence per step |

**`P04-GATE` phase-specific verification:** SKU unique under race, media access and orphan cleanup, correct stocktake, fitting data privacy, renter warning factual scope, 5k asset bounded query.

**Issue closure:** each `P04-S...` task requires its own PASS evidence; only after every task issue closes may `P04-GATE` evaluate the phase aggregate against §11.4 and §11.5. The milestone must remain OPEN until `P04-GATE` also closes.

#### P05 milestone — Calendar, reservation and pricing

**Implementation issues: 11. Gate: `P05-GATE`. Release: MVP.**

| Issue ID | GitHub issue title | Detailed implementation/verification source |
|---|---|---|
| `P05-S01` | Implement interval helper | §8 → `P05-S01`; source code, tests and evidence per step |
| `P05-S02` | Availability query | §8 → `P05-S02`; source code, tests and evidence per step |
| `P05-S03` | Price preview | §8 → `P05-S03`; source code, tests and evidence per step |
| `P05-S04` | Atomic hold | §8 → `P05-S04`; source code, tests and evidence per step |
| `P05-S05` | Confirm booking | §8 → `P05-S05`; source code, tests and evidence per step |
| `P05-S06` | Expire holds | §8 → `P05-S06`; source code, tests and evidence per step |
| `P05-S07` | Cancel reservation | §8 → `P05-S07`; source code, tests and evidence per step |
| `P05-S08` | Reschedule reservation | §8 → `P05-S08`; source code, tests and evidence per step |
| `P05-S09` | Calendar and booking UI | §8 → `P05-S09`; source code, tests and evidence per step |
| `P05-S10` | Concurrency gate | §8 → `P05-S10`; source code, tests and evidence per step |
| `P05-S11` | Bounded availability dan cancellation | §8 → `P05-S11`; source code, tests and evidence per step |

**`P05-GATE` phase-specific verification:** 24h hold bypass after expiry even without cleanup, half-open interval boundaries, multi-asset atomicity, ≥20 real staging race rounds, cancellation/no-show and DP policy.

**Issue closure:** each `P05-S...` task requires its own PASS evidence; only after every task issue closes may `P05-GATE` evaluate the phase aggregate against §11.4 and §11.5. The milestone must remain OPEN until `P05-GATE` also closes.

#### P06 milestone — Rental lifecycle and returns

**Implementation issues: 11. Gate: `P06-GATE`. Release: MVP.**

| Issue ID | GitHub issue title | Detailed implementation/verification source |
|---|---|---|
| `P06-S01` | Transition service | §8 → `P06-S01`; source code, tests and evidence per step |
| `P06-S02` | Preparation | §8 → `P06-S02`; source code, tests and evidence per step |
| `P06-S03` | Pre-pickup QC | §8 → `P06-S03`; source code, tests and evidence per step |
| `P06-S04` | Pickup | §8 → `P06-S04`; source code, tests and evidence per step |
| `P06-S05` | Extension | §8 → `P06-S05`; source code, tests and evidence per step |
| `P06-S06` | Partial return | §8 → `P06-S06`; source code, tests and evidence per step |
| `P06-S07` | Full return and lost items | §8 → `P06-S07`; source code, tests and evidence per step |
| `P06-S08` | Late fee preview | §8 → `P06-S08`; source code, tests and evidence per step |
| `P06-S09` | Completion | §8 → `P06-S09`; source code, tests and evidence per step |
| `P06-S10` | Rental screens | §8 → `P06-S10`; source code, tests and evidence per step |
| `P06-S11` | Lost custody dan minimum maintenance | §8 → `P06-S11`; source code, tests and evidence per step |

**`P06-GATE` phase-specific verification:** Pickup/return custody, partial returns, extension without displacement, overdue derived from custody, rented→lost audited, inspection fees.

**Issue closure:** each `P06-S...` task requires its own PASS evidence; only after every task issue closes may `P06-GATE` evaluate the phase aggregate against §11.4 and §11.5. The milestone must remain OPEN until `P06-GATE` also closes.

#### P07 milestone — Finance, fines and expenses

**Implementation issues: 12. Gate: `P07-GATE`. Release: MVP.**

| Issue ID | GitHub issue title | Detailed implementation/verification source |
|---|---|---|
| `P07-S01` | Invoice calculation | §8 → `P07-S01`; source code, tests and evidence per step |
| `P07-S02` | Payment recording | §8 → `P07-S02`; source code, tests and evidence per step |
| `P07-S03` | Payment verification | §8 → `P07-S03`; source code, tests and evidence per step |
| `P07-S04` | Payment correction | §8 → `P07-S04`; source code, tests and evidence per step |
| `P07-S05` | Deposit receipt and application | §8 → `P07-S05`; source code, tests and evidence per step |
| `P07-S06` | Refund workflow | §8 → `P07-S06`; source code, tests and evidence per step |
| `P07-S07` | Denda and damage | §8 → `P07-S07`; source code, tests and evidence per step |
| `P07-S08` | Expense management | §8 → `P07-S08`; source code, tests and evidence per step |
| `P07-S09` | Finance screens | §8 → `P07-S09`; source code, tests and evidence per step |
| `P07-S10` | Integrate rental gates | §8 → `P07-S10`; source code, tests and evidence per step |
| `P07-S11` | Reconciliation tests | §8 → `P07-S11`; source code, tests and evidence per step |
| `P07-S12` | MVP report, PDF dan pilot gate | §8 → `P07-S12`; source code, tests and evidence per step |

**`P07-GATE` phase-specific verification:** IDR integer overflow/overpay, pending transfer, immutable signed correction, deposit reclassification, cancellation refund reason, Rp50k/day penalty, receipt via Android share sheet and MVP readiness.

**Issue closure:** each `P07-S...` task requires its own PASS evidence; only after every task issue closes may `P07-GATE` evaluate the phase aggregate against §11.4 and §11.5. The milestone must remain OPEN until `P07-GATE` also closes.

#### P08 milestone — Owner to-do and garment maintenance

**Implementation issues: 7. Gate: `P08-GATE`. Release: AUTOMATION.**

| Issue ID | GitHub issue title | Detailed implementation/verification source |
|---|---|---|
| `P08-S01` | Task creation | §8 → `P08-S01`; source code, tests and evidence per step |
| `P08-S02` | Task execution | §8 → `P08-S02`; source code, tests and evidence per step |
| `P08-S03` | Laundry lifecycle | §8 → `P08-S03`; source code, tests and evidence per step |
| `P08-S04` | Repair lifecycle | §8 → `P08-S04`; source code, tests and evidence per step |
| `P08-S05` | Maintenance cost | §8 → `P08-S05`; source code, tests and evidence per step |
| `P08-S06` | Conflict work item | §8 → `P08-S06`; source code, tests and evidence per step |
| `P08-S07` | Owner work screens | §8 → `P08-S07`; source code, tests and evidence per step |

**`P08-GATE` phase-specific verification:** Laundry buffer and maintenance block calendar correctly, task/job idempotency and manual override audit.

**Issue closure:** each `P08-S...` task requires its own PASS evidence; only after every task issue closes may `P08-GATE` evaluate the phase aggregate against §11.4 and §11.5. The milestone must remain OPEN until `P08-GATE` also closes.

#### P09 milestone — Owner notifications and automation

**Implementation issues: 7. Gate: `P09-GATE`. Release: AUTOMATION.**

| Issue ID | GitHub issue title | Detailed implementation/verification source |
|---|---|---|
| `P09-S01` | Device registration | §8 → `P09-S01`; source code, tests and evidence per step |
| `P09-S02` | Reminder scheduling | §8 → `P09-S02`; source code, tests and evidence per step |
| `P09-S03` | In-app notification | §8 → `P09-S03`; source code, tests and evidence per step |
| `P09-S04` | Push worker | §8 → `P09-S04`; source code, tests and evidence per step |
| `P09-S05` | Reconciliation cron | §8 → `P09-S05`; source code, tests and evidence per step |
| `P09-S06` | Job monitor | §8 → `P09-S06`; source code, tests and evidence per step |
| `P09-S07` | Native reminder test | §8 → `P09-S07`; source code, tests and evidence per step |

**`P09-GATE` phase-specific verification:** Correct timezone due reminders, notification permission/FCM setup on real Android, token revoke, retries/backoff and dedup safely recorded.

**Issue closure:** each `P09-S...` task requires its own PASS evidence; only after every task issue closes may `P09-GATE` evaluate the phase aggregate against §11.4 and §11.5. The milestone must remain OPEN until `P09-GATE` also closes.

#### P10 milestone — Dashboard, reports and settings

**Implementation issues: 8. Gate: `P10-GATE`. Release: AUTOMATION.**

| Issue ID | GitHub issue title | Detailed implementation/verification source |
|---|---|---|
| `P10-S01` | Dashboard aggregates | §8 → `P10-S01`; source code, tests and evidence per step |
| `P10-S02` | Cashflow report | §8 → `P10-S02`; source code, tests and evidence per step |
| `P10-S03` | Rental and inventory reports | §8 → `P10-S03`; source code, tests and evidence per step |
| `P10-S04` | Export CSV | §8 → `P10-S04`; source code, tests and evidence per step |
| `P10-S05` | Settings | §8 → `P10-S05`; source code, tests and evidence per step |
| `P10-S06` | Dashboard UI | §8 → `P10-S06`; source code, tests and evidence per step |
| `P10-S07` | Audit UI | §8 → `P10-S07`; source code, tests and evidence per step |
| `P10-S08` | Report reconciliation | §8 → `P10-S08`; source code, tests and evidence per step |

**`P10-GATE` phase-specific verification:** Reports use effective transaction dates, cash ≠ profit, daily rollup reconciles ledger, pagination and 5k-asset performance.

**Issue closure:** each `P10-S...` task requires its own PASS evidence; only after every task issue closes may `P10-GATE` evaluate the phase aggregate against §11.4 and §11.5. The milestone must remain OPEN until `P10-GATE` also closes.

#### P11 milestone — Hardening and acceptance

**Implementation issues: 9. Gate: `P11-GATE`. Release: PRODUCTION.**

| Issue ID | GitHub issue title | Detailed implementation/verification source |
|---|---|---|
| `P11-S01` | Security review | §8 → `P11-S01`; source code, tests and evidence per step |
| `P11-S02` | Regression suite | §8 → `P11-S02`; source code, tests and evidence per step |
| `P11-S03` | Concurrency and network | §8 → `P11-S03`; source code, tests and evidence per step |
| `P11-S04` | Performance | §8 → `P11-S04`; source code, tests and evidence per step |
| `P11-S05` | Android compatibility | §8 → `P11-S05`; source code, tests and evidence per step |
| `P11-S06` | Backup restore | §8 → `P11-S06`; source code, tests and evidence per step |
| `P11-S07` | Migration rehearsal | §8 → `P11-S07`; source code, tests and evidence per step |
| `P11-S08` | Client UAT | §8 → `P11-S08`; source code, tests and evidence per step |
| `P11-S09` | Release candidate gate | §8 → `P11-S09`; source code, tests and evidence per step |

**`P11-GATE` phase-specific verification:** Full regression and threat model, real 20-round concurrency suite, backup restore, legal privacy assessment, Android UAT accepted.

**Issue closure:** each `P11-S...` task requires its own PASS evidence; only after every task issue closes may `P11-GATE` evaluate the phase aggregate against §11.4 and §11.5. The milestone must remain OPEN until `P11-GATE` also closes.

#### P12 milestone — Production and handover

**Implementation issues: 7. Gate: `P12-GATE`. Release: PRODUCTION.**

| Issue ID | GitHub issue title | Detailed implementation/verification source |
|---|---|---|
| `P12-S01` | Production credentials | §8 → `P12-S01`; source code, tests and evidence per step |
| `P12-S02` | Deploy backend | §8 → `P12-S02`; source code, tests and evidence per step |
| `P12-S03` | Import opening stock | §8 → `P12-S03`; source code, tests and evidence per step |
| `P12-S04` | Build signed Android | §8 → `P12-S04`; source code, tests and evidence per step |
| `P12-S05` | Production smoke | §8 → `P12-S05`; source code, tests and evidence per step |
| `P12-S06` | Handover | §8 → `P12-S06`; source code, tests and evidence per step |
| `P12-S07` | Post-release verification | §8 → `P12-S07`; source code, tests and evidence per step |

**`P12-GATE` phase-specific verification:** Signed Google Play internal testing track, production migration/rollback, Sentry privacy/alerts, owner approvals and operational handover.

**Issue closure:** each `P12-S...` task requires its own PASS evidence; only after every task issue closes may `P12-GATE` evaluate the phase aggregate against §11.4 and §11.5. The milestone must remain OPEN until `P12-GATE` also closes.

### 11.9 Phase-specific verification issue template

```md
<!-- soena-task-id: PXX-GATE -->
# [PXX-GATE] Independent phase verification & milestone closure
## Objective
Independently verify PXX and its release-dependent invariants before closing the milestone.
## Implementation issues
- [ ] <PXX-S... GitHub issue links; expand from section 11.8>
## Mandatory quality checks
- [ ] Every linked implementation issue CLOSED with merged PR and evidence
- [ ] Required quality-gate PASS for final SHA; no mandatory skipped/cancelled
- [ ] Unit, integration, UI, Android E2E, negative and regression suites executed as applicable
- [ ] Domain-specific verification in section 11.8 and baseline in section 11.4 PASS
- [ ] Staging smoke, audit, privacy/security/financial checks where relevant
- [ ] Logbook, documentation and ADR references complete
- [ ] Independent review / owner release approval where required
## Evidence
Table: Check | Expected | Actual | Command/artifact | Commit SHA | CI run URL | Reviewer | PASS/FAIL
## Decision
PASS / FAIL / BLOCKED | Reviewer | UTC timestamp | Follow-up bugs | Milestone closure date
```

### 11.10 Current implementation status (as of 15 December 2026)

| Item | Plan | Proven actual |
|---|---|---|
| Repository | `yan-ulc/soena_management` | Read access verified; repository observed empty during bootstrap attempt. |
| Push README/blueprint | Commit master specification and governance files | **NOT DONE**; GitHub integration returned HTTP 403 on `create_file`. |
| Milestones/issues | 12 + 116 + 12 = 128 issues | **NOT DONE**; GitHub integration returned HTTP 403 on `create_issue`; milestone write not demonstrated. |
| Branch rules/Projects | Required checks, PR approval, project statuses | **NOT DONE**; requires repository administration access. |
| CI app tests | Real package/lint/type/backend/UI/E2E checks | **NOT DONE**; no runnable app or build results. |
| Offline bootstrap archive | README, blueprint, instructions, local manifest and importer | Prepared as a local artifact; still requires authorized push/apply and API read-after-write validation. |

**No claims of GitHub setup completion may be made solely from this section.** The operator should reopen the status table after the GitHub API confirms created resources and all mandatory checks run successfully.

