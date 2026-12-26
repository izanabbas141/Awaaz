# Presentation guide

About 10 minutes. Practise once with the same computer and internet connection.

## The day before

- [ ] Run `START_AWAAZ.bat`, enter the EC2 address and passphrase, then run `CHECK_SERVICES.bat`.
- [ ] Say one sentence in each language you will show. Note which work well.
- [ ] Check in Settings → services whether Saraiki uses its own model or the fallback.
- [ ] Run `BACKUP_DATABASE.bat`.
- [ ] Take screenshots in case the internet fails. `npm run demo` also works offline, without voice.

## Set up

Open two windows: owner in Edge, customer in a private window. Use invented names and phone numbers. Log both in **before** you start, because login codes appear in the launcher window.

## Script

| Minutes | Show | Say |
|---|---|---|
| 0-1 | Login page | Many shopkeepers keep credit in a notebook and find typing difficult. Awaaz lets them speak in their own language |
| 1-2 | Dashboard | These are calculated from real records with MongoDB aggregation |
| 2-4 | Say: علی کو گاہک بنائیں، فون 03001234567. Then: علی کو کرسی کا 5000 روپے کا بل بھیجیں | The sentence is prepared, not saved. I check it, then confirm |
| 4-5 | Customer window. Give 500 off, then: علی نے 2000 روپے دے دیے | 5000, then 4500, then 2500. The customer's page changes by itself |
| 5-6 | Say or type: علی نے سو روپے دیے | A word may be missing before سو, so Awaaz asks. It never guesses money |
| 6-7 | Switch the interface to Sindhi or Pashto, repeat one sentence | One pipeline, five languages |
| 7-8 | Bill as PDF, share link with QR code | |
| 8-9 | Architecture picture | Node and MongoDB on the laptop; Kafka, Redis, Whisper and Qwen in Docker on AWS, through SSH |
| 9-10 | Limitations | Accuracy with real recordings is not measured yet, and regional texts need review. That is my next step |

## If something fails

| Problem | Do this |
|---|---|
| Voice does not work | Type the same sentence. "Speech runs on AWS; the shop can continue without it" is part of the design |
| Wrong word recognised | Correct the text and press Understand. It shows why the review step exists |
| Internet is off | Use `START_AWAAZ.bat --no-aws` |

## Do not claim

- "100% accurate". The 540 sentences are text tests.
- "The AI saves the bill". The owner saves it.
- "Works in production". It is a prototype on one laptop.
- "Saraiki has its own model", unless the services page says so.
