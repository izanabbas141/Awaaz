# Limitations and next steps

## Limits today

| Area | Limit |
|---|---|
| Speech accuracy | Not measured. No recordings were available |
| Saraiki | The dedicated model needs personal approval and is for non-commercial use. Without it, a Punjabi model is used and shown as a fallback |
| Regional wording | Interface texts and command patterns in Punjabi, Pashto, Sindhi and Saraiki need review by fluent speakers |
| Unusual sentences | Depend on Qwen3 4B on a CPU. Measured live on 26 December 2026 with four typed Urdu sentences: 4 to 17 seconds, about 40 seconds when the model was cold. It misread one sale as a purchase; the app now refuses that and says it did not understand. After 75 seconds the app stops waiting. The owner can always correct the text or use a form |
| Names | Similar names are offered as a choice; speech may still write a new name differently |
| Login codes | Shown in the launcher window. SMS needs a contract with a provider |
| Payments | Cash, bank, Easypaisa and JazzCash are recorded, not collected. Real payment needs merchant accounts |
| Reminders | Delivered inside the app, not by SMS or WhatsApp |
| Online access | Runs on one laptop. Phones need HTTPS for the microphone |
| Staff | One owner login for each business; no separate rights for employees |
| Reliability | One MongoDB member on one laptop. Make backups |
| Offline | The app opens and keeps typed drafts. Records cannot be saved without the server |
| Events | One Kafka broker with one copy of each event. Records are safe in MongoDB |

## Next steps

1. Record 30 sentences for each language, measure, and improve the weakest patterns first.
2. Have fluent speakers review the texts.
3. Publish behind HTTPS with an SMS gateway.
4. Add staff accounts with rights.
5. Send reminders through WhatsApp Business or SMS.
6. Run a three-member MongoDB replica set and scheduled backups to another place.
7. Test with a few real shops.
