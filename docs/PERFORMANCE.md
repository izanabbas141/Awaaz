# Performance

Measured on 26 December 2026 with `npm run benchmark`: i5-8250U, 8 GB memory, Node 24.18, a real temporary MongoDB replica set with 500 customers, 10,000 invoices and 6,666 payments. Cache and events ran inside the app; there was no network, Redis, Kafka or speech service. Raw values: [performance.json](../evidence/performance.json).

| What | P50 | P95 | Target |
|---|---|---|---|
| Understanding a sentence with rules | 0.1 ms | 0.3 ms | |
| Typed command until the review card | 45 ms | 54 ms | under 300 ms: met |
| Dashboard from cache | 3 ms | 4 ms | under 500 ms: met |
| Dashboard calculated new | 63 ms | 78 ms | |
| One page of invoices | 11 ms | 15 ms | |
| Confirm: transaction saved | 24 ms | 27 ms | |
| Confirm until the customer's live event | 24 ms | 27 ms | under 2 s: met |
| Voice command | not measured | not measured | under 5 s: open |

In a real browser test, the customer's page showed the new balance 0.4 to 0.6 seconds after the owner pressed Confirm. The two browsers and the server were on one computer.

**What to expect with AWS.** Redis and Kafka add the network time to the server. Voice adds the upload and Whisper on a CPU. The first command after a start or a change of language is slower because a model must be loaded. These times are unknown until `npm run evaluate` runs with recordings.

**Why it is fast:** rules before the language model, indexes that begin with the business id, aggregation inside MongoDB, cached reports, and lists loaded page by page.
