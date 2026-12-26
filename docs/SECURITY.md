# Security

This is a self-review with automated tests, not an independent security audit.

| Risk | Protection | Test |
|---|---|---|
| One shop sees another's records | The business id comes from the signed token and is added to every query in `Store.guard`; a missing or different id is an error | `tests/api/isolation.test.js`, `platform.test.js` |
| A customer sees someone else's bills | Queries use the customer's own verified phone; shop costs are never sent | `platform.test.js` |
| Guessing login codes | Random six digits, stored as HMAC, five minutes, five attempts, one per 30 seconds, six per hour, limits per address | `platform.test.js` |
| Stolen login | Access token lives 15 minutes in memory. Refresh token is in an HttpOnly, SameSite=Strict cookie, changes on every use, and reuse of an old one ends the session | `platform.test.js` |
| The language model does something harmful | It can only return known actions as data. Names, phones and amounts must occur in the sentence. Then the normal rules and the owner's confirmation follow. It has no database access | `commands.test.js`, `platform.test.js` |
| Wrong or repeated financial entry | Strict schemas, whole numbers, one transaction, one-time confirmation, retry keys, revision check | `ledger.test.js` |
| Script injection | React escapes text; a strict Content-Security-Policy allows scripts only from the app itself | Browser tests run with it |
| Oversized or false uploads | 5 MB and 31 seconds for audio, checked with FFprobe; logos checked by content and size; JSON up to 32 KB | `platform.test.js` |
| Secrets in logs | Logs contain request ids, status and times, not addresses, names, phones or tokens. Codes are printed only in development; production refuses to send codes without an SMS gateway | `platform.test.js`, launcher test |
| Open service ports | MongoDB and the app listen on 127.0.0.1; AWS services are reached only through SSH | Settings |
| Guessing invoice links | 192-bit random token, only its hash is stored, 30 days, can be revoked | `platform.test.js` |
| Vulnerable packages | npm audit: 0 known on 26 December 2026 | `evidence/npm-audit.txt` |

**Voice recordings** are deleted as soon as they become text, also after an error. Names and sentences remain in the shop's own command history.

## Before real use

- Put the app behind HTTPS and set `NODE_ENV=production`.
- Use a real SMS gateway; codes in a window are for development only.
- Encrypt the laptop's disk (BitLocker) and keep backups private.
- Restrict SSH on EC2 to your own address, and update the server regularly.
- Have someone independent test the app.
- Decide how long records are kept, and tell customers.
