# Viva questions

## Project

**What problem does it solve?** Small shops keep bills and credit on paper. Typing in business software is slow for them, and customers cannot see what they owe. Awaaz lets the owner speak, and shows the customer the same balance.

**Why must the owner confirm?** Speech recognition makes mistakes. With money, one wrong word matters. The review card is the last check, and nothing financial is saved before it.

**What is new in V5?** A React interface, suppliers, purchases, expenses, returns, reports in PDF and Excel, a new grammar, an event outbox, safer login, backups, one-click start, and tests with a real database and browser.

## Speech and language

**What happens to my voice?** FFprobe checks the length, the service filters noise, Whisper turns it into text, and the file is deleted.

**What is INT8 quantisation?** Model weights are stored as 8-bit integers instead of 32-bit floating-point numbers. The model needs about a quarter of the memory and runs faster on a CPU, with a small loss of accuracy.

**Why rules and a language model?** Rules answer in under a millisecond, cost nothing and always behave the same. The model helps with sentences the rules do not know.

**How do you stop the model inventing an amount?** `groundedActions` compares every name, phone and amount with the sentence. If one was not said, the answer is rejected.

**How is ڈھائی ہزار understood?** `parseNumber` knows fractions: ڈھائی is 2.5, multiplied by 1000 gives 2500.

**Is Saraiki really supported?** Text commands and the interface are. Speech has a dedicated model, but it needs the author's approval. Without it, the Punjabi model is used and the app says so.

**What is WER?** Word error rate: wrong, missing and extra words divided by the words actually said. We have not measured it yet, because no recordings were made.

## Database

**Why a replica set on one laptop?** MongoDB supports transactions on replica sets, not on a standalone server. One member is enough for that, but gives no protection if the laptop fails.

**Give an ACID example.** "Bill of 9000 and 2000 off" creates an invoice, a discount, notices and an audit entry. If the discount fails, the invoice is not saved either.

**Two people sell the last item. What happens?** Both read quantity 1. The first transaction changes it. The second sees that the value has changed, tries again, and gets "not enough stock".

**How are shops kept apart?** Every record has a `tenantId`. It comes from the signed token, not from the request, and `Store.guard` adds it to every query.

**Why whole rupees?** Decimal numbers in computers are not exact. 0.1 + 0.2 is not exactly 0.3. Whole numbers are.

**What is aggregation?** Calculation inside the database in stages: `$match`, `$group`, `$sort`. The dashboard does not load all invoices into the app.

## Events and cache

**Why Kafka?** It separates saving from the work that follows, such as notices and audit, and keeps events when a consumer is down. For one shop it is more than needed; it is included to show the architecture and to allow more services later.

**What if Kafka stops?** Records are saved. Events stay in the command document (transactional outbox) and are sent later.

**What if an event arrives twice?** Each event has a fixed id. The unique index in `processed` lets each consumer group handle it once.

**What is a dead-letter topic?** After three failed attempts, an event goes to `business.dead-letter`, so it does not block the others.

**What does Redis do?** It keeps finished reports for a minute and counts requests for limits. After a change, a generation number is raised, so old reports are no longer used.

## Security

**How does login work?** Phone and six-digit code. Then a 15-minute access token and a 7-day refresh token that changes on every use.

**Why a cookie for the refresh token?** JavaScript cannot read an HttpOnly cookie, so a harmful script cannot steal it. SameSite=Strict stops other sites from using it.

**Authentication or authorisation?** Authentication: who are you (code, token). Authorisation: what may you do (owner or customer, which shop).

**Can someone tell the AI to delete everything?** No. It can only return known actions, there is no "delete everything" action, and the owner must confirm.

## Architecture

**Is this microservices?** Partly. Speech, language model, Kafka, Redis and database are separate services. The business part is one application, because bill, stock and payment must change in one transaction.

**Why SSH port forwarding?** The AWS services have no login of their own. Through SSH they are reachable only with my key, and no extra port is open on the internet.

**Why Docker?** The same software versions on every server, and the speech service can be replaced or restored alone.

**How does the customer see changes at once?** The browser keeps a Socket.IO connection. The server puts it in a room for that phone number and sends a short signal; the page then loads its own data through the normal, protected API.

**What would you improve first?** Record real speakers, measure each language, and correct the weakest patterns.
