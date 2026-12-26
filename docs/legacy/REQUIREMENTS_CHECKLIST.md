# CSC337 v2 requirement audit
The implementation is an academic local prototype, not an independently certified production deployment.

| Requirement | v2 code and verification status |
|---|---|
| Microphone, multipart upload, duration limits | Implemented; injected recognizer/transport API test passed; real audio still needs evaluation. |
| AI stages | Whisper ASR, conservative common-command rules, Qwen multilingual structured interpretation, Zod validation. Low-confidence review and failed-command recovery verified with injected inputs. Real Qwen/Whisper inference on laptop/EC2 not reverified in v2. |
| Action catalogue, corrections, multi-action | Nine actions; 50 demo fixtures, common Urdu rules and multi-action tests passed. Complex live multi-language commands require evaluation. |
| Confirmation, cancellation, ambiguity | Verified in API tests: no write before confirm; choose customer/invoice; edit failed command; reject invalid amounts and duplicate confirm. |
| Persistent MongoDB transactions | Implemented, prior v1 real Mongo result supplied by user; updated v2 isolated Mongo integration must run on user's replica set. |
| Customer portal | Invoice, payment, discount, due, reminder, inbox implemented; totals and notification API tests passed, static UI rendering verified. |
| OTP, JWT, role and tenant separation | Local dev OTP, hashed storage, session refresh, access control; six isolation checks passed. Real SMS and secure public deployment not included. |
| Kafka workflow | Preferred speech-command transport, interpreted/confirmed/domain/audit, durable outbox and retries; simulated tests pass. Real broker delivery/recovery pending v2 verification. |
| Redis | Dashboard cache/invalidation with DB fallback; offline behavior tests passed; real Redis performance pending. |
| Responsive localized dashboard | Updated owner/customer layouts and manual fields; five language labels. Static render test passed; real browser E2E blocked in workspace by missing browser. Native translation review remains. |
| Real recordings across five languages | Manifest of 65 prompts included; real consenting audio and accuracy measurements pending. Saraiki acoustic proxy disclosed. |
| Security and performance | Validation, role checks, rate limits, upload limits; live security scan, dependency audit, benchmarks and EXPLAIN still require evidence. |
| CI and repository | CI workflow included, GitHub publication not performed in v2. |
| Documentation | Updated README, upgrade guide, workflow verification and architecture. Previous report/diagram files describe v1; update report with actual v2 evidence. |
