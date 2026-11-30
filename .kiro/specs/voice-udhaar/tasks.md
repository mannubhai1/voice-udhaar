# Implementation Plan: Voice Udhaar

## Overview

Traceability ID: VOICE-UDHAAR-20261130. Chain: REQ-XXX (requirements.md) to DES-XXX (design.md) to TSK-XXX (this file) to tests tagged with REQ-XXX.

The app is a client-only React + Vite + TypeScript project in `/Users/manurbhav.arya/Documents/SMTG/voice-udhaar/` (the "app root"). All paths below are relative to the app root. The design uses TypeScript, so no language question is needed. Testing uses Vitest (`vitest --run`) and fast-check.

Order of work: the pure core and the core path first (parser, add order, balance, payment, undo, duplicate guard), then the first working screen, then Docker immediately after it, then all remaining features, documentation and the audit.

Test conventions:
- Every test title carries its REQ tag, for example `[REQ-016] duplicate at 29 minutes`, inside a `describe('REQ-016', ...)` block (REQ-025.5).
- Property tests live one file per property in `tests/properties/` (for example `p07-number-script-independence.test.ts`) so parallel tasks never write the same file. Each uses `numRuns: 100` or more and a title starting `Feature: voice-udhaar, Property N`.
- Unit tests live in `tests/unit/`.

## Tasks

- [x] 1. Project scaffold, Language_File and pure parser
  - [x] 1.1 TSK-001 Scaffold the Vite + React + TypeScript project
    - Create the app root with `package.json` (scripts `dev`, `build` = `tsc && vite build`, `test` = `vitest --run`), strict `tsconfig.json`, `vite.config.ts` (base `/`, Vitest config), `index.html` titled Voice Udhaar, `.env.example` with placeholder `VITE_OPTIONAL_FEATURE_KEY=your-key-here`, and the folder layout from the design (`src/lang`, `src/parser`, `src/dialogue`, `src/ledger`, `src/storage`, `src/speech`, `src/ui`, `src/hooks`, `tests/unit`, `tests/properties`)
    - Add dev dependencies vitest, fast-check, jsdom, @testing-library/react
    - Add a `featureAvailable(name)` helper in `src/ui/StatusBanner.tsx` that shows "key not set" for an empty optional variable and never throws
    - Trace: DES-001, DES-017
    - _Requirements: REQ-001, REQ-026, REQ-025_

  - [x] 1.2 TSK-002 Build the Language_File
    - Create `src/lang/types.ts`, `hi.ts`, `en.ts`, `mr.ts`, `index.ts` with the `LanguagePack` shape: number words (1-10, tens, `sau`/`सौ` multiplier), Devanagari digits, command lists (yes, no, delete, balanceQuery, paymentVerb, newCustomer, addMenu, addOrder, cancel), connectors, currency units, filler words
    - Include Marathi number words (`don` = 2) and Marathi command words in `mr.ts`
    - `index.ts` merges all packs into one lexicon so the parser never branches on language
    - Trace: DES-002
    - _Requirements: REQ-009, REQ-007, REQ-010, REQ-011_

  - [x] 1.3 TSK-003 Ledger data model, preload data, balance and order amount
    - Create `src/ledger/types.ts` (Customer, MenuItem, OrderLine, Entry, Payment, Ledger), `preload.ts` (menu shikanji 30, sandwich 50, cold coffee 60, water 20 with synonyms; customers Rohan, Rohit, Aman, Priya, Sharma ji with Devanagari synonyms), `balance.ts` (`balance`, `orderAmount`)
    - `preload.ts` is the only file containing literal prices or names
    - Trace: DES-008
    - _Requirements: REQ-002, REQ-003_

  - [x] 1.4 TSK-004 Normalizer and number parser
    - `src/parser/normalize.ts`: NFC, lowercase Latin, Devanagari digits to ASCII, strip punctuation except `,` and `₹`, split `₹200` to `₹ 200`, collapse whitespace; idempotent
    - `src/parser/numbers.ts`: `parseNumber(tokens, start, lexicon)` for ASCII and Devanagari digit strings, words 1-10, tens (bees, pachaas), `sau`/`सौ` multiplier (`do sau` 200, `paanch sau` 500, bare `sau` 100); greedy longest match, null when none
    - Read all words from the Language_File only
    - Trace: DES-003, DES-004
    - _Requirements: REQ-007, REQ-008_

  - [x] 1.5 TSK-005 Levenshtein and exact-match-first resolver
    - `src/parser/fuzzy.ts`: `levenshtein`, `threshold(name)` (1 if length at most 5, else 2), `resolve(spoken, candidates)` returning `exact`, `fuzzy`, `ambiguous` or `none`
    - Order: exact match on name or synonym first (no distance computation); two exact owners give `ambiguous`; otherwise minimum distance per candidate within threshold
    - Trace: DES-005
    - _Requirements: REQ-011, REQ-018_

  - [x] 1.6 TSK-006 Pure parser for add_order, confirm words and unknown
    - `src/parser/types.ts` (Intent, CustomerRef, ParserContext) and `src/parser/parse.ts` (`parse(text, ctx)`)
    - Classify in priority order: yes/no/cancel in confirming and disambiguating states, then add_order, else `unknown`
    - Split items on connectors (`aur`, `और`, `and`, `,`); read optional quantity per segment; default quantity 1 with `quantityAssumed`; resolve customer and items through TSK-005; read customer from text before filler words such as `ke naam pe`, `ke khate mein`, `ne`
    - Parser must not touch localStorage, DOM, window, clock or speech APIs and must never throw
    - Trace: DES-006
    - _Requirements: REQ-006, REQ-007, REQ-008, REQ-010, REQ-011, REQ-012_

  - [x] 1.7 TSK-007 Unit tests for scaffold, language file, numbers, fuzzy and parser
    - `tests/unit/parser.test.ts`, `numbers.test.ts`, `fuzzy.test.ts`, `normalize.test.ts`, `static-purity.test.ts`
    - Cover Devanagari, Roman Hinglish and mixed-script orders ("तीन शिकंजी, एक सैंडविच", "teen shikanji, ek sandvich", "Rohan ke naam pe 3 shikanji add karo")
    - Cover number words 1-10, `das`, `bees`, `pachaas`, `sau`, `do sau` 200, `paanch sau` 500, `२००`, Marathi `don`
    - Cover exact-match-first ("Rohan" with Rohan and Rohit selects Rohan), fuzzy threshold (5 vs 6 characters), Levenshtein known pairs (kitten/sitting = 3), missing quantity flag, 140 rupee order
    - Static test: files under `src/parser`, `src/dialogue`, `src/ledger` contain no `localStorage`, `document`, `window` or `Date.now`, and no Hindi or Marathi word literals in parser logic
    - Trace: DES-001, DES-002, DES-003, DES-004, DES-005, DES-006
    - _Requirements: REQ-006, REQ-007, REQ-008, REQ-009, REQ-011, REQ-025_

  - [x] 1.8 Write property test for number parsing
    - **Property 7: Number parsing is script independent**
    - **Validates: Requirements 7.1, 7.2, 7.3, 7.4**

  - [x] 1.9 Write property test for normalization
    - **Property 11: Normalization is idempotent and invariant to case, punctuation and spacing**
    - **Validates: Requirements 8.4**

  - [x] 1.10 Write property test for exact-match-first
    - **Property 13: Exact match wins and skips fuzzy matching**
    - **Validates: Requirements 11.3, 11.4, 18.1**

  - [x] 1.11 Write property test for fuzzy threshold
    - **Property 14: Fuzzy acceptance follows the length threshold**
    - **Validates: Requirements 11.5, 11.6, 18.2**

  - [x] 1.12 Write property test for Levenshtein metric
    - **Property 15: Levenshtein is a metric**
    - **Validates: Requirements 11.5**

  - [x] 1.13 Write property test for parser determinism
    - **Property 5: Parser is deterministic**
    - **Validates: Requirements 6.1, 6.3**

  - [x] 1.14 Write property test for unknown text
    - **Property 6: Text without known words yields unknown**
    - **Validates: Requirements 6.5**

  - [x] 1.15 Write property test for default quantity
    - **Property 8: Missing quantity defaults to one and sets the flag**
    - **Validates: Requirements 7.6**

  - [x] 1.16 Write property test for script-independent orders
    - **Property 9: Same order in any script gives the same Intent**
    - **Validates: Requirements 8.1, 8.2, 11.1, 11.2**

  - [x] 1.17 Write property test for multi-item extraction
    - **Property 10: Multiple items are all extracted**
    - **Validates: Requirements 8.3**

  - [x] 1.18 Write property test for confirm words
    - **Property 12: Yes and no words map to confirm intents while confirming**
    - **Validates: Requirements 10.1, 10.2**

- [x] 2. Add order with confirmation (state machine, ledger, storage, read-back)
  - [x] 2.1 TSK-008 Storage layer
    - `src/storage/ledgerStore.ts`: `load()` (empty gives Preload_Data, valid gives stored data, invalid gives Preload_Data with `resetNotice`), `save()` (catch `setItem` errors and report a non-blocking warning), `resetToPreload()`; key `voiceUdhaar.ledger.v1` with `version` field and a structural validator
    - Trace: DES-009
    - _Requirements: REQ-002_

  - [x] 2.2 TSK-009 Ledger operations for orders
    - `src/ledger/operations.ts`: `commitOrder(ledger, draft, now)` creating an active Entry with items (name, quantity, unit price), amount equal to `orderAmount`, timestamp; pure and immutable
    - Trace: DES-008
    - _Requirements: REQ-002, REQ-003, REQ-012_

  - [x] 2.3 TSK-010 Reply templates
    - `src/lang/replies.ts`: `renderReply(key, params)` returning Devanagari, Hinglish and spoken forms; add keys `orderReadback`, `quantityAssumed`, `rejected` ("Dobara bolein."), `repeatQuestion`, `listening`, with exact required strings
    - Trace: DES-014
    - _Requirements: REQ-004, REQ-007, REQ-009, REQ-012_

  - [x] 2.4 TSK-011 Dialogue state machine for the order flow
    - `src/dialogue/types.ts` and `transition.ts`: four states only (idle, listening, confirming, disambiguating), events, effects, `MachineContext` with `speaking`, `meetsThreshold(c)` (true for undefined, 0 or NaN)
    - Implement idle to confirming(order) with read-back, YES to commit plus chime to idle, NO to "Dobara bolein." to idle, off-script input repeats the question, FINAL_TRANSCRIPT ignored while `speaking`
    - `commit` effect only from YES on a final pending action
    - Trace: DES-010
    - _Requirements: REQ-010, REQ-012, REQ-020, REQ-021_

  - [x] 2.5 TSK-012 Unit tests for storage, order operations, replies and machine
    - `tests/unit/storage.test.ts` (empty, valid, corrupt, quota error with mocked localStorage, reset), `operations.test.ts`, `replies.test.ts` (exact strings), `transition.test.ts` (every order-flow row, speaking guard, confidence rule)
    - Trace: DES-009, DES-008, DES-014, DES-010
    - _Requirements: REQ-002, REQ-012, REQ-020, REQ-021, REQ-025_

  - [x] 2.6 Write property test for storage round trip
    - **Property 1: Ledger storage round trip**
    - **Validates: Requirements 2.2, 2.3, 2.7**

  - [x] 2.7 Write property test for malformed storage
    - **Property 2: Malformed storage resets to preload**
    - **Validates: Requirements 2.5**

  - [x] 2.8 Write property test for order amount
    - **Property 4: Order amount is the sum of quantity times price and uses stored prices**
    - **Validates: Requirements 3.4, 2.4, 12.6**

  - [x] 2.9 Write property test for confidence rule
    - **Property 16: Confidence rule**
    - **Validates: Requirements 20.2, 20.5**

  - [x] 2.10 Write property test for confirm-before-write
    - **Property 17: Nothing is saved without confirmation**
    - **Validates: Requirements 12.3, 12.4, 12.5, 10.4, 16.3, 16.4, 17.3**

  - [x] 2.11 Write property test for return to idle
    - **Property 18: Return to idle clears pending action**
    - **Validates: Requirements 21.4, 13.3**

  - [x] 2.12 Write property test for off-script input
    - **Property 19: Off-script input in confirming or disambiguating repeats the question**
    - **Validates: Requirements 21.5**

  - [x] 2.13 Write property test for the speaking guard
    - **Property 20: Transcripts are ignored while speaking**
    - **Validates: Requirements 20.6**

  - [x] 2.14 Write property test for reply parameters
    - **Property 27: Replies contain their parameters**
    - **Validates: Requirements 12.1, 12.2, 14.1, 14.2, 7.7, 4.7, 22.4**

- [x] 3. Balance query
  - [x] 3.1 TSK-013 Balance query end to end in the core
    - Extend `parse.ts` with `balance_query` (`kitna baaki`, `कितना बाकी`); add `lastRecords(customerId, 5)` to `src/ledger/balance.ts` including payments and deleted records; extend `transition.ts` to speak and show the balance with the last 5 records and stay in idle; add `balanceReply` template
    - Trace: DES-006, DES-008, DES-010, DES-014
    - _Requirements: REQ-013, REQ-010_

  - [x] 3.2 TSK-014 Unit tests for balance query
    - `tests/unit/balance-query.test.ts`: Devanagari, Roman and mixed inputs, last 5 ordering, deleted and payment records included, idle after answer
    - Trace: DES-006, DES-008, DES-010
    - _Requirements: REQ-013, REQ-025_

  - [x] 3.3 Write property test for last five records
    - **Property 23: Last five records include payments and deleted ones**
    - **Validates: Requirements 13.2**

- [x] 4. Payment
  - [x] 4.1 TSK-015 Payment flow in the core
    - Extend `parse.ts` with `payment` (verbs `diye`, `दिए`; units `rupaye`, `rupees`, `रुपये`, `₹`; amount from digits or number words); extend `operations.ts` with `commitPayment`; extend `transition.ts` with the payment confirmation card and read-back with new balance; add `paymentReadback` template
    - Trace: DES-006, DES-008, DES-010, DES-014
    - _Requirements: REQ-014, REQ-007, REQ-003_

  - [x] 4.2 TSK-016 Unit tests for payment
    - `tests/unit/payment.test.ts`: "Rohan ne do sau rupaye diye" and "Rohan ne 200 rupaye diye" give payment 200, `₹200`, `२०० rupees`, confirm lowers balance, no write before YES
    - Trace: DES-006, DES-008, DES-010
    - _Requirements: REQ-014, REQ-007, REQ-025_

  - [x] 4.3 Write property test for balance
    - **Property 3: Balance equals active entries minus active payments**
    - **Validates: Requirements 3.1, 3.2, 14.3**

- [x] 5. Undo (delete with confirmation, stays visible as deleted)
  - [x] 5.1 TSK-017 Undo flow in the core
    - Extend `parse.ts` with `undo_last` (`hata do`, `हटा दो`); add `undoTarget` and `softDelete` (status `deleted`, `deletedAt`) to the ledger module; extend `transition.ts` with confirming(undo) and the "nothing to remove" reply; deleted records remain in lists
    - Trace: DES-006, DES-008, DES-010, DES-014
    - _Requirements: REQ-015, REQ-003_

  - [x] 5.2 TSK-018 Unit tests for undo
    - `tests/unit/undo.test.ts`: newest active record across entries and payments, soft delete keeps the record, balance excludes it, nothing-to-remove path, YES and NO paths
    - Trace: DES-008, DES-010
    - _Requirements: REQ-015, REQ-025_

  - [x] 5.3 Write property test for undo
    - **Property 22: Undo targets the newest active record and soft-deletes it**
    - **Validates: Requirements 15.1, 15.2, 15.3, 15.4**

- [x] 6. Duplicate guard
  - [x] 6.1 TSK-019 Duplicate detection and warning step
    - Add `findDuplicate(order, entries, now)` to `parse.ts`: same customer, same multiset of (item, quantity), active Entry, elapsed at most 30 minutes; set `duplicate.minutes = floor(elapsed / 60000)`
    - Extend `transition.ts` with order step `duplicate`: speak `duplicateWarning`, YES moves to the final read-back, NO discards; add template
    - Trace: DES-007, DES-010, DES-014
    - _Requirements: REQ-016_

  - [x] 6.2 TSK-020 Unit tests for duplicate guard
    - `tests/unit/duplicate.test.ts`: 12 minutes flagged, 29 and 30 minutes flagged, 31 minutes not flagged, deleted Entry not flagged, different quantity not flagged, exact warning text, YES continues, NO adds nothing
    - Trace: DES-007, DES-010
    - _Requirements: REQ-016, REQ-025_

  - [x] 6.3 Write property test for duplicate window
    - **Property 21: Duplicate detection window**
    - **Validates: Requirements 16.1, 16.5, 16.6**

- [x] 7. First working screen (core path end to end)
  - [x] 7.1 TSK-021 Basic recognizer and speaker wrappers
    - `src/speech/recognizer.ts`: wrap `SpeechRecognition ?? webkitSpeechRecognition`, `interimResults = true`, `continuous = false`, start with `hi-IN`, emit interim and final (with confidence), stop on demand
    - `src/speech/speaker.ts`: `speak`, `isSpeaking`, utterance `lang` `hi-IN`, `onEnd` callback
    - Trace: DES-011, DES-012
    - _Requirements: REQ-005, REQ-022_

  - [x] 7.2 TSK-022 App hook `useVoiceUdhaar`
    - `src/hooks/useVoiceUdhaar.ts`: holds ledger, dialogue state, `speaking`; for each input (final transcript, typed text, tap) call `meetsThreshold`, `parse(text, ctx)` with `now = Date.now()` (only clock read), `transition`, then run effects (`speak`, `commit` plus `save`, `chime` via Web Audio beep, start and stop listening)
    - Stop the recognizer before each `speak` and restart only after the utterance ends
    - Trace: DES-016, DES-011, DES-012
    - _Requirements: REQ-005, REQ-012, REQ-020, REQ-021_

  - [x] 7.3 TSK-023 Main screen components and app entry
    - `src/ui/App.tsx`, `MicButton.tsx` (at least 96x96 px, pulse and "सुन रहा हूँ… / Sun raha hoon…" while listening, tap again stops), `Transcript.tsx` (interim then final above the mic), `TypedInput.tsx` (same parse and transition path as speech), `ConfirmationCard.tsx` (customer, items with quantity, amount, new balance, "हाँ / Haan" and "दोबारा बोलें / Dobara bolein" buttons, green tick), `EntriesList.tsx` (today's Entries and Payments with customer, items, amount, time, status, running balance; deleted rows labelled "हटाया / deleted" with deletion time), `ChoiceButtons.tsx`, `main.tsx`
    - Every reply shown in Devanagari with Hinglish beneath; every label Devanagari with a smaller English label; `todayRecords(now, entries, payments)` added to `src/ledger/balance.ts`
    - Layout order: confirmation or choices, reply, entries, typed input, transcript, mic at the bottom
    - Trace: DES-015, DES-008, DES-016
    - _Requirements: REQ-004, REQ-005, REQ-012, REQ-013, REQ-015, REQ-024_

  - [x] 7.4 TSK-024 UI and end-to-end core path tests
    - `tests/unit/ui-core-path.test.tsx` (jsdom, Testing Library, mocked speech): typed "Rohan ke naam pe 3 shikanji aur 1 sandwich" shows a card with 140 rupees, Haan saves and the entries list updates without reload; balance query; payment; undo shows the record labelled deleted; repeat order inside 30 minutes shows the duplicate warning
    - Check mic button 96 px token, Transcript above mic, Devanagari plus English labels, tap buttons present while confirming
    - Trace: DES-015, DES-016, DES-010
    - _Requirements: REQ-004, REQ-012, REQ-013, REQ-014, REQ-015, REQ-016, REQ-024, REQ-025_

  - [x] 7.5 Write property test for today's list
    - **Property 24: Today's list contains exactly today's records**
    - **Validates: Requirements 24.1**

- [x] 8. Docker setup (immediately after the first working screen)
  - [x] 8.1 TSK-025 Multi-stage Dockerfile and nginx config
    - `Dockerfile`: stage 1 `node:20-alpine` runs `npm ci` and `npm run build`; stage 2 `nginx:alpine` copies `dist` to `/usr/share/nginx/html` and a custom `nginx.conf` over the default
    - `nginx.conf`: `listen 80`, `root /usr/share/nginx/html`, `try_files $uri /index.html`
    - Trace: DES-017
    - _Requirements: REQ-026_

  - [x] 8.2 TSK-026 Compose file, .dockerignore and .gitignore
    - `docker-compose.yml`: one service with `build: .` and `ports: ["3000:80"]`
    - `.dockerignore` excluding `node_modules` and `dist`; `.gitignore` excluding `node_modules`, `dist` and `.env`
    - Trace: DES-017, DES-001
    - _Requirements: REQ-026, REQ-001_

  - [x] 8.3 TSK-027 Packaging static test and Docker verification script
    - `tests/unit/packaging.test.ts`: assert required lines in `Dockerfile` (multi-stage, node, nginx), `docker-compose.yml` (`build: .`, `3000:80`), `nginx.conf`, `.dockerignore`, `.gitignore`, `.env.example`, `package.json` scripts (`test` is `vitest --run`)
    - `scripts/verify-docker.sh`: runs `docker compose up --build -d`, polls `http://localhost:3000` until it answers, checks the HTML contains the Voice Udhaar title and root element and not the default nginx or Vite page, then runs `docker compose down`
    - Trace: DES-017, DES-001
    - _Requirements: REQ-026, REQ-001, REQ-025_

  - [x] 8.4 TSK-028 Verify `docker compose up --build` serves Voice Udhaar at http://localhost:3000
    - Run `scripts/verify-docker.sh` and fix any Dockerfile, nginx or compose problem it reveals; if Docker is unavailable in the environment, report that clearly instead of marking the task complete
    - Trace: DES-017
    - _Requirements: REQ-026_

- [x] 9. Checkpoint - Core path and Docker
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Setup by voice
  - [x] 10.1 TSK-029 New customer and add menu item
    - Extend `parse.ts` with `new_customer` ("Naya customer, Amit", `नया ग्राहक`) and `add_menu_item` ("Menu mein chai add karo, 15 rupaye"); extend `operations.ts` with `addCustomer` and `addMenuItem` (reject names or synonyms that already exist, case and script insensitive); extend `transition.ts` with confirming(new_customer) and confirming(add_menu_item) and the "already exists" reply; add templates
    - Trace: DES-006, DES-008, DES-010, DES-014
    - _Requirements: REQ-017, REQ-009_

  - [x] 10.2 TSK-030 Unit tests for setup by voice
    - `tests/unit/setup.test.ts`: Amit and chai examples in Devanagari, Roman and mixed forms, saved only after YES, duplicate name leaves the ledger unchanged
    - Trace: DES-006, DES-008, DES-010
    - _Requirements: REQ-017, REQ-025_

  - [x] 10.3 Write property test for setup duplicates
    - **Property 26: Setup never creates duplicates**
    - **Validates: Requirements 17.4**

- [x] 11. Error handling (silence, low confidence, similar names, unknown item, missing info)
  - [x] 11.1 TSK-031 Silence timeout and low-confidence confirmation
    - Recognizer: 5000 ms silence timer started on `start`, cleared on first result, emits SILENCE_TIMEOUT and maps `no-speech` to it; machine speaks "Kuch sunai nahi diya, dobara bolein" and keeps the mic ready
    - Machine: confidence below 0.6 enters confirming(low_confidence) with "Maine suna: {text}. Sahi hai?"; YES re-dispatches the heard text through the parser, NO discards and returns to idle; add templates
    - Trace: DES-011, DES-010, DES-014
    - _Requirements: REQ-020_

  - [x] 11.2 TSK-032 Similar names, unknown customer and disambiguation
    - Machine: ambiguous customer enters `disambiguating` and speaks "{a} ya {b}?"; CHOOSE resumes the original intent with that customer; unknown customer speaks "Naya customer banayein?" with Haan and Dobara buttons and, on YES, adds the customer and continues the original intent
    - UI: render candidate buttons through `ChoiceButtons.tsx`
    - Trace: DES-010, DES-005, DES-015, DES-014
    - _Requirements: REQ-018, REQ-011_

  - [x] 11.3 TSK-033 Unknown item, missing customer, missing amount, assumed quantity
    - Parser: return `unknown` with reason `unknown_item` and the unmatched text, `missing_customer`, `missing_amount`
    - Machine: speak "Ye item menu mein nahi hai" and read the menu names; ask for the customer name or the amount and stay idle; append the quantity-assumed note to the read-back when `quantityAssumed` is true
    - Trace: DES-006, DES-010, DES-014
    - _Requirements: REQ-019, REQ-007_

  - [x] 11.4 TSK-034 Unit tests for error handling
    - `tests/unit/errors.test.ts` with fake timers: 5 s silence, confidence 0.59 vs 0.6 vs 0 vs undefined, low-confidence YES and NO, "Rohin" disambiguation to Rohan or Rohit, "Rohan" exact, unknown customer creation and resume, "2 pizza" unknown item, missing customer, missing amount, assumed-quantity note
    - Trace: DES-010, DES-011, DES-005, DES-006
    - _Requirements: REQ-018, REQ-019, REQ-020, REQ-007, REQ-025_

  - [x] 11.5 Write property test for disambiguation resume
    - **Property 25: Disambiguation resumes the original intent**
    - **Validates: Requirements 18.4**

- [x] 12. Speech layer fallbacks
  - [x] 12.1 TSK-035 Capability detection, Fallback_Mode and language retry
    - `src/speech/capabilities.ts`: `detectCapabilities(win)` returning `recognitionSupported`, `secureContext` (secure or localhost), `hasHindiVoice`
    - Recognizer: on start failure or `language-not-supported` with `hi-IN` retry once with `en-IN`; map `not-allowed` and `service-not-allowed` to `permission-denied`
    - Hook and `StatusBanner.tsx`: show a clear message and switch to Fallback_Mode for unsupported browser or denied permission; show "microphone requires HTTPS or localhost" on insecure non-localhost origins
    - Trace: DES-011, DES-013, DES-016, DES-015
    - _Requirements: REQ-005, REQ-023_

  - [x] 12.2 TSK-036 Hindi voice selection and no-voice message
    - `speaker.ts`: choose the first voice with `lang` starting `hi` (prefer `hi-IN`), re-select on `voiceschanged`; when none exists, `speak` is a no-op, `hasHindiVoice()` is false and the UI shows a "no Hindi voice" message; every reply is always displayed as text
    - Trace: DES-012, DES-013
    - _Requirements: REQ-022_

  - [x] 12.3 TSK-037 Fallback_Mode tap flow and tests
    - Ensure Haan, Nahi and candidate buttons render for every pending confirmation, with or without voice, and the full flow (order, payment, balance, undo, duplicate guard, setup) works through the typed input and taps
    - `tests/unit/speech.test.ts` with mocked `SpeechRecognition` and `speechSynthesis`: hi-IN start, en-IN retry, permission denied, unsupported browser, insecure origin, no Hindi voice, `voiceschanged` re-selection; `tests/unit/fallback-flow.test.tsx` for the tap flow
    - Trace: DES-011, DES-012, DES-013, DES-015
    - _Requirements: REQ-005, REQ-022, REQ-023, REQ-025_

- [x] 13. Try saying list and Reset demo data
  - [x] 13.1 TSK-038 Try saying list
    - `src/ui/TryList.tsx`: 10 example phrases covering order, balance, payment, undo, duplicate and setup, each tappable and submitted through the same path as typed text; add to `App.tsx`
    - Trace: DES-015
    - _Requirements: REQ-004_

  - [x] 13.2 TSK-039 Reset demo data button
    - "Reset demo data" button with a confirm step calling `resetToPreload`; show the "data was reset" notice when storage was malformed
    - Trace: DES-009, DES-015
    - _Requirements: REQ-002_

  - [x] 13.3 TSK-040 Tests for Try saying and Reset
    - `tests/unit/try-reset.test.tsx`: exactly 10 phrases, tapping one runs the parser, reset requires confirmation, stored data replaced by Preload_Data, reset notice shown for corrupt storage
    - Trace: DES-015, DES-009
    - _Requirements: REQ-002, REQ-004, REQ-025_

- [x] 14. Styling and theme
  - [x] 14.1 TSK-041 Theme, typography and responsive layout
    - `src/ui/theme.css`: warm yellow-orange palette as CSS variables, base font size at least 18px, mic button 96px, flex-column layout with `max-width: 100%` and `overflow-x: hidden`, no fixed widths above 360px, Devanagari-primary labels with smaller English beneath
    - Trace: DES-015
    - _Requirements: REQ-004_

  - [x] 14.2 TSK-042 Theme tests
    - `tests/unit/theme.test.ts`: WCAG contrast of text-to-background tokens at least 4.5:1, font-size tokens at least 18px, mic token at least 96px, no fixed width over 360px in the CSS
    - Trace: DES-015
    - _Requirements: REQ-004, REQ-025_

- [x] 15. Documentation
  - [x] 15.1 TSK-043 README
    - `README.md`: what Voice Udhaar is; run with Docker (`docker compose up --build`, port 3000); run with npm (`npm install && npm run dev`); browser support (Chrome on Android, microphone needs HTTPS or localhost); 60-second demo script (order, balance, payment, undo, duplicate guard, setup by voice); how to add a language (new `src/lang/<code>.ts` exporting a `LanguagePack`, registered in `src/lang/index.ts`, no parser change)
    - Trace: DES-018
    - _Requirements: REQ-027_

  - [x] 15.2 TSK-044 README static test
    - `tests/unit/readme.test.ts`: README contains the required sections and commands
    - Trace: DES-018
    - _Requirements: REQ-027, REQ-025_

- [x] 16. Traceability audit
  - [x] 16.1 TSK-045 Traceability and coverage audit test
    - `tests/unit/traceability.test.ts`: every REQ-001 to REQ-027 has at least one test whose title carries its tag; `npm test` runs once without watch mode; application code exceeds 300 lines and no Vite starter content remains
    - Trace: DES-017, DES-001
    - _Requirements: REQ-025, REQ-026_

- [x] 17. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Traceability Matrix (REQ to DES to TSK)

| REQ | DES | TSK |
|-----|-----|-----|
| REQ-001 | DES-001 | TSK-001, TSK-026, TSK-027 |
| REQ-002 | DES-009, DES-008, DES-015 | TSK-003, TSK-008, TSK-009, TSK-039, TSK-040 |
| REQ-003 | DES-008, DES-015 | TSK-003, TSK-009, TSK-015, TSK-017 |
| REQ-004 | DES-015, DES-014 | TSK-010, TSK-023, TSK-038, TSK-041, TSK-042 |
| REQ-005 | DES-011, DES-015, DES-016 | TSK-021, TSK-022, TSK-023, TSK-035 |
| REQ-006 | DES-006, DES-003 | TSK-004, TSK-006, TSK-007 |
| REQ-007 | DES-004, DES-006, DES-014 | TSK-004, TSK-006, TSK-010, TSK-015, TSK-033 |
| REQ-008 | DES-003, DES-006 | TSK-004, TSK-006, TSK-007 |
| REQ-009 | DES-002, DES-014 | TSK-002, TSK-010, TSK-029 |
| REQ-010 | DES-002, DES-006, DES-010 | TSK-002, TSK-006, TSK-011, TSK-013 |
| REQ-011 | DES-005, DES-002 | TSK-002, TSK-005, TSK-032 |
| REQ-012 | DES-010, DES-014, DES-015, DES-016 | TSK-009, TSK-010, TSK-011, TSK-022, TSK-023 |
| REQ-013 | DES-008, DES-010, DES-015 | TSK-013, TSK-014, TSK-023 |
| REQ-014 | DES-010, DES-014, DES-008 | TSK-015, TSK-016 |
| REQ-015 | DES-008, DES-010, DES-015 | TSK-017, TSK-018, TSK-023 |
| REQ-016 | DES-007, DES-010, DES-014 | TSK-019, TSK-020 |
| REQ-017 | DES-006, DES-010 | TSK-029, TSK-030 |
| REQ-018 | DES-005, DES-010, DES-015 | TSK-005, TSK-032, TSK-034 |
| REQ-019 | DES-006, DES-010, DES-014 | TSK-033, TSK-034 |
| REQ-020 | DES-010, DES-011, DES-012 | TSK-011, TSK-022, TSK-031, TSK-034 |
| REQ-021 | DES-010 | TSK-011, TSK-012, TSK-022 |
| REQ-022 | DES-012, DES-014 | TSK-021, TSK-036, TSK-037 |
| REQ-023 | DES-013, DES-015 | TSK-035, TSK-037 |
| REQ-024 | DES-008, DES-015 | TSK-023, TSK-024 |
| REQ-025 | Testing Strategy | TSK-007, TSK-012, TSK-045 and every test task |
| REQ-026 | DES-017, DES-001 | TSK-001, TSK-025 to TSK-028, TSK-045 |
| REQ-027 | DES-018 | TSK-043, TSK-044 |

## Notes

- Tasks marked with `*` are optional property tests and can be skipped for a faster MVP. Each names one design property and the requirement clauses it validates.
- Unit test tasks (not marked `*`) are required because REQ-025 mandates parser, machine, balance and Levenshtein coverage and tests tagged with REQ identifiers.
- Task 8.4 requires Docker on the machine; if it is missing, report that and do not mark the task done.
- Property tests each live in their own file so parallel waves never write the same file.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["1.4", "1.5"] },
    { "id": 3, "tasks": ["1.6"] },
    { "id": 4, "tasks": ["1.7", "1.8", "1.9", "1.10", "1.11", "1.12", "1.13", "1.14", "1.15", "1.16", "1.17", "1.18"] },
    { "id": 5, "tasks": ["2.1", "2.2", "2.3"] },
    { "id": 6, "tasks": ["2.4"] },
    { "id": 7, "tasks": ["2.5", "2.6", "2.7", "2.8", "2.9", "2.10", "2.11", "2.12", "2.13", "2.14"] },
    { "id": 8, "tasks": ["3.1"] },
    { "id": 9, "tasks": ["3.2", "3.3"] },
    { "id": 10, "tasks": ["4.1"] },
    { "id": 11, "tasks": ["4.2", "4.3"] },
    { "id": 12, "tasks": ["5.1"] },
    { "id": 13, "tasks": ["5.2", "5.3"] },
    { "id": 14, "tasks": ["6.1"] },
    { "id": 15, "tasks": ["6.2", "6.3"] },
    { "id": 16, "tasks": ["7.1"] },
    { "id": 17, "tasks": ["7.2"] },
    { "id": 18, "tasks": ["7.3"] },
    { "id": 19, "tasks": ["7.4", "7.5"] },
    { "id": 20, "tasks": ["8.1", "8.2"] },
    { "id": 21, "tasks": ["8.3"] },
    { "id": 22, "tasks": ["8.4"] },
    { "id": 23, "tasks": ["9"] },
    { "id": 24, "tasks": ["10.1"] },
    { "id": 25, "tasks": ["10.2", "10.3"] },
    { "id": 26, "tasks": ["11.1"] },
    { "id": 27, "tasks": ["11.2"] },
    { "id": 28, "tasks": ["11.3"] },
    { "id": 29, "tasks": ["11.4", "11.5"] },
    { "id": 30, "tasks": ["12.1"] },
    { "id": 31, "tasks": ["12.2"] },
    { "id": 32, "tasks": ["12.3"] },
    { "id": 33, "tasks": ["13.1"] },
    { "id": 34, "tasks": ["13.2"] },
    { "id": 35, "tasks": ["13.3"] },
    { "id": 36, "tasks": ["14.1"] },
    { "id": 37, "tasks": ["14.2"] },
    { "id": 38, "tasks": ["15.1"] },
    { "id": 39, "tasks": ["15.2"] },
    { "id": 40, "tasks": ["16.1"] },
    { "id": 41, "tasks": ["17"] }
  ]
}
```
