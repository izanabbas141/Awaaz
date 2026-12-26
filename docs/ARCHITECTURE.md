# Architecture

One Node.js application owns the business rules. Speech, language model, events and cache are separate services. If one of those stops, records can still be saved.

The pictures below are also available as PNG files in [docs/diagrams](diagrams).

## System

MongoDB is the only source of truth. Redis and Kafka can be lost without losing a record.

```mermaid
flowchart TB
  O[Owner browser] <-->|web and live events| A
  C[Customer browser] <-->|web and live events| A
  subgraph Laptop
    A[Express API + Socket.IO<br/>port 3000]
    M[(MongoDB replica set<br/>awaazLocal, port 27018)]
    T{{SSH tunnel}}
    A --> M
    A --> T
  end
  subgraph EC2[AWS EC2: Docker, reachable only through the tunnel]
    R[(Redis<br/>cache, limits)]
    K[[Kafka<br/>events]]
    W[FastAPI + Faster Whisper<br/>speech, INT8]
    L[Ollama, Qwen3 4B<br/>only if rules fail]
  end
  T --> R & K & W & L
```

## From speech to the customer's page

Text and forms follow the same path; a form starts at the review card.

```mermaid
sequenceDiagram
  actor Owner
  participant UI as Browser
  participant API as Express
  participant K as Kafka
  participant W as Whisper
  participant P as Rules / Qwen
  participant DB as MongoDB
  actor Customer
  Owner->>UI: Speaks one sentence
  UI->>API: Audio (max 30 s)
  API->>DB: Command: received
  API->>K: voice.command.received
  K->>API: pipeline consumer
  API->>W: Audio + language
  W-->>API: Text, confidence, model route
  Note over API: Audio file is deleted
  API->>P: Text
  P-->>API: Strict actions (Zod)
  API->>DB: Find customer, items, invoice
  API-->>UI: Review card
  Owner->>UI: Confirm
  UI->>API: decision = confirm
  API->>DB: One transaction: records, notice, audit, outbox
  API-->>UI: Completed
  API-->>Customer: New balance (Socket.IO)
  API->>K: business.domain and topic events
```

## Understanding a sentence

Rules come first because they are fast, free and predictable. The language model only helps with sentences the rules do not know, and its answer is rejected if it contains a name, phone or amount that was not said.

```mermaid
flowchart TB
  A[Audio] --> B[FFprobe: length 0.3 to 31 s]
  B --> C[Filter rumble, level volume]
  C --> D{Dedicated model<br/>installed?}
  D -->|yes| E[Regional Whisper Small, INT8]
  D -->|no| F[Fallback model<br/>shown as fallback]
  E & F --> G[Text]
  H[Typed text] --> G
  G --> I[Normalise script, digits, spelling]
  I --> J{Grammar and rules<br/>understand it?}
  J -->|yes| K[Strict actions]
  J -->|detail missing| L[Ask the owner]
  J -->|no| M[Qwen3 4B, JSON only]
  M --> N{Every name, phone and<br/>amount was really said?}
  N -->|yes| K
  N -->|no| L
  K --> O[Zod schema and business rules]
  O --> P[Review card]
  L --> P
```

## Events

Events are saved inside the same transaction as the records (transactional outbox) and published afterwards. Each event has a fixed id, so receiving one twice changes nothing.

```mermaid
flowchart LR
  T[(Transaction<br/>command + outbox)] --> F[Outbox publisher<br/>every 10 s and after commit]
  F --> CC[[command.confirmed]]
  F --> D[[business.domain]]
  F --> X[[customer.created, invoice.created,<br/>payment.recorded, discount.applied,<br/>inventory.updated, reminder.created,<br/>notification.requested]]
  V[[voice.command.received]] --> G1[pipeline-v1]
  G1 --> I[[command.interpreted]] --> G2[status-v1]
  CC --> G3[executor-v1<br/>recovery]
  D --> G4[notification-v1<br/>cache, live events]
  V & I & CC & D & X --> G5[audit-v1]
  G1 & G2 & G3 & G4 & G5 -.->|3 attempts, backoff| DL[[business.dead-letter]]
```

## Data flow



```mermaid
flowchart TB
  O([Owner]) -->|speech, text, forms| P1((1 Understand))
  P1 -->|prepared actions| P2((2 Review))
  O -->|correct, confirm, cancel| P2
  P2 -->|confirmed actions| P3((3 Save))
  D1[(Customers, products,<br/>suppliers)] --> P1
  P3 --> D1
  P3 --> D2[(Invoices, payments,<br/>purchases, expenses)]
  P3 --> D3[(Notices, audit, events)]
  D2 --> P4((4 Report))
  P4 -->|dashboard, PDF, Excel| O
  D2 --> P5((5 Customer page))
  D3 --> P5
  P5 -->|bills, balance, notices| C([Customer])
```

## Records

Fields and indexes are listed in [Database](DATABASE.md).

```mermaid
erDiagram
  BUSINESS ||--o{ CUSTOMER : has
  BUSINESS ||--o{ PRODUCT : stocks
  BUSINESS ||--o{ SUPPLIER : "buys from"
  BUSINESS ||--o{ EXPENSE : records
  BUSINESS ||--o{ COMMAND : prepares
  BUSINESS ||--o{ AUDIT_LOG : keeps
  CUSTOMER ||--o{ INVOICE : receives
  CUSTOMER ||--o{ REMINDER : receives
  CUSTOMER ||--o{ NOTIFICATION : reads
  INVOICE ||--|{ ITEM : contains
  INVOICE ||--o{ PAYMENT : "is paid by"
  INVOICE ||--o{ DISCOUNT : "is reduced by"
  INVOICE ||--o{ SHARE : "is opened with"
  PRODUCT ||--o{ INVENTORY_MOVEMENT : "changes by"
  SUPPLIER ||--o{ PURCHASE : sells
  SUPPLIER ||--o{ SUPPLIER_PAYMENT : "is paid by"
  COMMAND ||--o{ DOMAIN_EVENT : produces
```

## Where it runs



```mermaid
flowchart TB
  subgraph Windows laptop
    S[START_AWAAZ.bat<br/>supervisor] --> MD[mongod 27018]
    S --> N[Node.js 3000]
    S --> T[ssh tunnel]
  end
  T -->|port 22, key + passphrase| E
  subgraph E[EC2 server]
    R[awaaz-redis 6379]
    K[awaaz-kafka 29092]
    W[awaaz-whisper 8000]
    O[awaaz-ollama 11434]
  end
  N --> MD
```

## Main decisions

| Decision | Reason |
|---|---|
| Every change is a *command*: prepare, review, confirm | One path to secure and test, for voice, text and forms alike |
| All actions of a command run in one MongoDB transaction | A bill without its discount, or a payment without its receipt, can never exist |
| Money is stored as whole rupees | No rounding errors. Paisa are not used in shop trade |
| Rules before the language model | Median under 1 ms against seconds on a CPU server, and the same sentence always gives the same result |
| The language model returns data, never database queries | It can only suggest one of 27 known actions, which then pass the same checks as a form |
| Every query contains the business id, added in one place (`Store.guard`) | A forgotten filter fails instead of showing another shop's records |
| The customer's notice is written in the transaction; Kafka only announces it | A Kafka outage delays an event but cannot lose a notice |
| Cached reports carry a generation number per business | Saving something makes all old reports of that business unusable at once |
| Refresh token in an HttpOnly cookie, access token only in memory | A script on the page cannot steal a long-lived login |

## When something is down

| Down | Effect |
|---|---|
| Whisper or tunnel | No voice. Typing and forms work |
| Ollama | Unusual sentences are not understood. Known patterns and forms work |
| Kafka | Commands run directly. Events wait in the outbox and are sent when Kafka returns |
| Redis | Reports are calculated each time. Request limits continue inside the app |
| MongoDB | Nothing can be saved, and the app says so. It never switches to temporary storage |
