# Awaaz v2 architecture
The previous diagrams and report generator in this folder describe the original release. This document supersedes their command-execution and notification sequence for v2.

```mermaid
flowchart TD
    A[Owner microphone] --> B[Whisper transcript + confidence]
    B --> C[Known command grammar or Qwen]
    T[Typed utterance] --> C
    C --> V[Strict action schema]
    M[Structured entry and correction] --> V
    V --> R[Identify customer and invoice]
    R --> P[Review / clarify / edit]
    P -->|Cancel| X[Cancelled command only]
    P -->|Confirm| TX[MongoDB transaction]
    TX --> L[Customer / invoice / payment / stock / reminder]
    TX --> N[Customer notification inbox]
    TX --> O[Completed command and durable event outbox]
    O --> K[Kafka confirmed and domain events]
    K --> S[Audit and notification consumers]
    N --> CP[Customer portal]
    L --> OP[Owner dashboard]
    TX --> I[Invalidate Redis dashboard cache]
```

Only confirmed commands execute. Failure to write any part rolls back all transaction writes. A duplicate confirmation cannot apply an action twice. The owner dashboard and customer inbox are readable immediately after commit without requiring the notification consumer to finish. The background publisher retries completed commands with unpublished events. Kafka uses stable event IDs and tenant keys; consumers may receive repeats, which must be idempotent. This design is intended for one local app server, not arbitrary distributed workers with separate local audio directories.

## APIs
- OTP: POST /api/auth/request, /api/auth/verify, /api/auth/refresh.
- Owner: POST /api/onboard/preview (voice preview); POST /api/onboard (confirmed name); GET /api/owner/state plus existing individual collection APIs.
- Command draft: POST /api/commands/audio, /api/commands/text, /api/commands/manual.
- Recovery: POST /api/commands/:id/revise, /choose, /choose-invoice.
- Commit/cancel: POST /api/commands/:id/decision with decision and revision.
- Customer: GET /api/customer returns business memberships, invoices, payments, reminders, notifications and computed totals.
- Service health: /api/health; metrics: /metrics.

## Data consistency
All business collections remain tenant-scoped. The only cross-tenant customer lookup is the authenticated phone membership lookup. Invoice totals use integer PKR: subtotal minus discount = total; total minus recorded payments = balance. Payments/discounts are limited to outstanding amount and the selected invoice. Duplicate customer phones are prevented per business, not globally. The customer cannot read owner data. Records from the earlier schema remain readable; new invoices and payments carry explicit customer IDs and invoice numbers. In-app notifications are inserted transactionally and broadcast through Socket.IO and Kafka without requiring an external gateway.
