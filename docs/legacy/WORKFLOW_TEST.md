# Full workflow verification — v2
Use a fresh owner account and an authorized test customer number. Never share live OTPs or real customer records publicly. A customer added under another owner will not appear in this business.

## First prove the business logic using structured forms
1. Log in as owner, type or speak business name, review and save it.
2. In the overview, choose the form tab. Create customer Ali with your test phone.
3. Review and confirm. Customer count must increase by one.
4. Create invoice for Ali, one Chair, Rs 5,000. Review and confirm. Sales and outstanding balance must rise by Rs 5,000.
5. Open an Incognito window on the same laptop, select **Customer** role, enter that exact customer number, request a fresh OTP from terminal. Keep both windows open.
6. Record a payment of Rs 1,000. Choose the invoice if there are multiple open invoices. Confirm. Customer shows Rs 1,000 paid and Rs 4,000 due.
7. Apply discount Rs 500 to the same invoice. Confirm. Customer shows original Rs 5,000, discount Rs 500, billed Rs 4,500, paid Rs 1,000 and due Rs 3,500.
8. Send a reminder. Confirm. Customer inbox shows the invoice, payment, discount and reminder, and the reminder amount is Rs 3,500.
9. Add stock with 50 tea packets at Rs 400. Check stock table. The application records inventory additions; an invoice does not implicitly deduct inventory.
10. Check today's sales, dues, and best customer. Check the command history and results. Copy/share an invoice summary if needed. The link is local-only and notifications are in-app.
11. Stop/restart the app and sign in again. Records should remain persistent.

## Now test Urdu voice one at a time
Each voice command opens a review card. If Whisper misunderstands, edit the transcript using the text tab or choose **Edit** to open a structured form. If the invoice has no product, enter an actual product. Do not confirm wrong amounts or customer selections.

| Action | Voice command |
| --- | --- |
| Customer add | علی کو گاہک بنائیں، فون نمبر 03001234568۔ |
| Invoice | علی کو پانچ ہزار روپے کا کرسی کا بل بھیجیں۔ |
| Payment | علی نے ایک ہزار روپے ادا کر دیے ہیں۔ |
| Stock | چائے کے پچاس پیکٹ چار سو روپے فی پیکٹ شامل کریں۔ |
| Reminder | علی کو بقایا رقم کی یاد دہانی بھیجیں۔ |
| Discount | علی کے بل میں پانچ سو روپے رعایت دیں۔ |
| Sales | آج کتنی فروخت ہوئی ہے؟ |
| Dues | کس کے پیسے باقی ہیں؟ |
| Best | اس ماہ میرا بہترین گاہک کون ہے؟ |
| Combined | علی کو پانچ سو روپے رعایت دیں اور آج کی فروخت بتائیں۔ |

Use a fresh test account/customer for repeated voice tests to avoid double invoicing or payments. Replace the example phone with an authorized test number.

## Optional real environment evidence
- `npm run test:mongo` verifies MongoDB transactions and persistence without testing production data.
- For the live health check, run `Invoke-RestMethod http://127.0.0.1:3000/api/health`.
- For live voice evaluation, record the consenting speakers' 65 samples listed in ai/evaluation-manifest.json and use npm run evaluate with your service environment. Do not claim five-language accuracy from the demo tests.
- Browser test: `npx playwright install chromium`, then `npm run test:e2e` after stopping the running app. This uses a local memory demo and isolated synthetic test numbers.
