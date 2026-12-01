# Voice Udhaar

## What it is

Voice Udhaar is a voice-first credit ledger (udhaar khata) for small shops. The screen and spoken replies are English only. The shopkeeper can speak or type in English or Hinglish (Hindi in Roman letters), for example "Add 3 shikanji for Aman" or "Aman ke naam pe 3 shikanji add karo". Devanagari input is still understood by the parser. The app turns the speech into ledger entries, reads balances aloud, records payments and can undo the last entry. It runs in the browser, and the ledger is stored on the device.

Preloaded customers: Rohan, Rohit, Aman, Priya, Sharma ji.
Preloaded menu: shikanji (30), sandwich (50), cold coffee (60), water (20).

## Run with Docker

```
docker compose up --build
```

Open http://localhost:3000 (the container's port 80 is published on port 3000).

## Run with npm

```
npm install && npm run dev
```

Open the URL that Vite prints.

Other commands:

- `npm run build` runs `tsc` and then `vite build`.
- `npm test` runs the test suite once with Vitest (`vitest --run`), including the fast-check property tests.

## Browser support

- Target: Chrome on Android.
- The microphone needs a secure context: HTTPS, or `localhost` / `127.0.0.1`. On any other plain-HTTP origin, voice input is unavailable.
- A small English / Hinglish toggle next to the mic picks the recognition language: English uses `en-IN`, Hinglish uses `hi-IN` (the default, because it still recognises English words and its Devanagari output is understood by the parser). The choice is saved in localStorage under `voice-udhaar:speech-lang`, separate from the ledger. If the chosen language fails to start or is unsupported, recognition retries once with the other language.
- The no-speech timer (8 s) starts only once the browser reports that the mic is capturing, and stops as soon as speech is detected. If nothing is heard, the app shows "Didn't catch that. Tap the mic and try again." once and does not restart the mic by itself.
- Spoken replies use an English (`en`) speech synthesis voice when the device has one, preferring `en-IN`. Without one, replies are shown as text only.
- Without speech recognition support you can still type commands, and the "Try saying" buttons work in any browser.

## 60-second demo

Each phrase can be spoken, typed, or tapped from the "Try saying" list (`src/ui/TryList.tsx`). Read-backs say only what is being saved (for example "Rohan, 2 shikanji, ₹60. Is that right?" or "Rohan paid ₹200. Is that right?") and never speak the running balance. The balance is spoken and shown only when you ask for it (step 3). Orders, payments, undo and setup commands are read back first and only saved after you confirm, for example with "yes" (or "haan") to confirm and "no" (or "nahi") to cancel, or with the Yes and No buttons.

1. **Order**: "Aman ke naam pe 3 shikanji add karo". Aman is charged 3 x 30 = 90.
2. **Order, English**: "Add 2 sandwich for Priya".
3. **Balance**: "Aman kitna baaki" or "How much does Aman owe". The app reads out what Aman owes.
4. **Payment**: "Priya ne 200 rupaye diye". The app accepts a payment even when Priya owes nothing. For a realistic balance, say "Priya ko ek cold coffee" first.
5. **Undo**: "hata do". The newest active record (order or payment, here the payment from step 4) is read back and, once confirmed, soft-deleted: it is marked deleted and stays in the ledger.
6. **Duplicate guard**: say "Sharma ji ko do paani" twice in quick succession. After the first order is confirmed, the second one triggers a duplicate warning and needs another "yes" before the normal read-back.
7. **Setup by voice**: "Naya customer, Amit" (or "New customer Amit"), then "Menu mein chai add karo, 15 rupaye" (or "Add chai to menu 15 rupees").

## Adding a language

1. Create `src/lang/<code>.ts` that exports a `LanguagePack` (type in `src/lang/types.ts`). A pack supplies number words, multipliers, Devanagari digits, the command words, connectors, currency units, filler words and optionally reply templates. See `src/lang/hi.ts`, `en.ts` and `mr.ts` for examples.
2. Register the pack in `src/lang/index.ts` by importing it and adding it to `languageFile.packs`.

The parser and dialogue code read only the merged lexicon, so no parser change is needed. Conflicting number values across packs throw an error when the lexicon is built.
