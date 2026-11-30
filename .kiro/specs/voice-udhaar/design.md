# Design Document

Traceability ID: VOICE-UDHAAR-DESIGN. Every DES element traces to one or more REQ items in `requirements.md`. Tasks (TSK) and tests (TEST) are added in the tasks phase.

## Overview

Voice Udhaar is a client-only React + Vite + TypeScript single-page app. A shopkeeper speaks or types an order in Hinglish. A pure parser converts the text to a structured Intent. A pure state machine decides what to say and what to confirm. Only after a spoken or tapped "yes" does the storage layer write to localStorage.

Design principles:

- Pure core, impure shell. Parser, state machine, balance and fuzzy matching are pure functions with no browser access (REQ-006, REQ-021). Speech, storage and React sit at the edge.
- One language file. Every word, phrase, number word, synonym and reply template is data in `src/lang/` (REQ-009).
- Exact match first, fuzzy second. Fuzzy matching runs only when no exact match exists (REQ-011, REQ-018).
- Confirm before write. No Entry or Payment is saved without confirmation (REQ-012).
- Keyless and backend-free (REQ-001).

### Research findings that inform the design

- Web Speech API recognition is available in Chrome (Android and desktop) as `webkitSpeechRecognition`. It requires a secure context (HTTPS or localhost) and microphone permission. Results expose `transcript` and `confidence`; confidence can be `0` for some results, which is why REQ-020.5 treats 0/undefined as "no confidence value". See [MDN SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) and [MDN SpeechRecognitionAlternative.confidence](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognitionAlternative/confidence).
- `speechSynthesis.getVoices()` can return an empty list until the `voiceschanged` event fires, so voice selection must be re-run on that event. See [MDN speechSynthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis/getVoices).
- Chrome ends recognition on its own after silence and fires `error` with `no-speech`, `not-allowed`, `language-not-supported` or `service-not-allowed`. The design maps these to retry, silence prompt or Fallback_Mode.
- Levenshtein distance is computed with the standard two-row dynamic programming algorithm, O(n*m). Names and items are short, so cost is negligible.
- Content was rephrased for compliance with licensing restrictions.

### Assumptions and requirement notes

- REQ-007 in `requirements.md` previously repeated criteria numbers 3, 4, 5; they are now numbered 1 to 8 sequentially. The design's interpretation is unchanged and matches the new numbering: 7.1 number words 1-10, 7.2 Devanagari digits, 7.3 tens/hundreds, 7.4 multi-digit strings, 7.5 the Rohan 200 example, 7.6 default quantity 1 with flag, 7.7 read-back states the assumption, 7.8 payment amount units. Traceability here is by REQ, not criterion number, to stay robust.
- "Today" in the entries list means the calendar day of the injected `now` in local time.
- Property-based testing library: fast-check with Vitest.

## Architecture

```mermaid
flowchart TD
    subgraph Edge[Impure shell]
        UI[React UI components]
        SR[speech/recognizer]
        SS[speech/speaker]
        ST[storage/ledgerStore]
    end
    subgraph Core[Pure core]
        P[parser/parse]
        N[parser/normalize + numbers]
        F[parser/fuzzy levenshtein]
        M[dialogue/transition]
        B[ledger/balance]
        L[lang/ Language_File]
    end
    SR -->|transcript, confidence| UI
    UI -->|text + LedgerContext| P
    P --> N
    P --> F
    N --> L
    F --> L
    P -->|Intent| M
    M --> L
    M -->|DialogueState + Effects| UI
    UI -->|Effects| ST
    UI -->|speak effect| SS
    ST --> B
    B --> UI
```

### Layering rules

1. `src/lang/`, `src/parser/`, `src/dialogue/`, `src/ledger/` import nothing from `react`, the DOM, `localStorage` or `window` (REQ-006.2).
2. Parser and dialogue logic import words only from `src/lang/` (REQ-009.2).
3. `src/speech/` and `src/storage/` are the only modules that touch browser APIs.
4. React components call the pure core through a single hook, `useVoiceUdhaar`, which runs the effects the state machine returns.

### Runtime flow

```mermaid
sequenceDiagram
    participant U as User
    participant UI as UI/Hook
    participant R as Recognizer
    participant P as Parser
    participant M as Machine
    participant S as Storage
    participant K as Speaker
    U->>UI: tap mic
    UI->>R: start(hi-IN)
    R-->>UI: interim text
    R-->>UI: final text + confidence
    UI->>P: parse(text, context)
    P-->>UI: Intent
    UI->>M: transition(state, event)
    M-->>UI: new state + effects
    UI->>K: speak(read-back)
    U->>UI: "haan" / tap Haan
    UI->>M: transition(confirming, confirm_yes)
    M-->>UI: commit effect, idle
    UI->>S: save Entry
```

### Project layout

```
src/
  lang/            index.ts, types.ts, hi.ts, en.ts, mr.ts, replies.ts
  parser/          normalize.ts, numbers.ts, fuzzy.ts, parse.ts, types.ts
  dialogue/        types.ts, transition.ts
  ledger/          types.ts, balance.ts, preload.ts, operations.ts
  storage/         ledgerStore.ts
  speech/          recognizer.ts, speaker.ts, capabilities.ts
  ui/              App.tsx, MicButton.tsx, Transcript.tsx, ConfirmationCard.tsx,
                   ChoiceButtons.tsx, EntriesList.tsx, TryList.tsx, TypedInput.tsx,
                   StatusBanner.tsx, theme.css
  hooks/           useVoiceUdhaar.ts
  main.tsx
tests/             (or colocated *.test.ts)
Dockerfile, docker-compose.yml, nginx.conf, .env.example, .gitignore, README.md
```

## Components and Interfaces

### DES-001: Project scaffold and keyless operation (REQ-001, REQ-026)

React 18, Vite, TypeScript (strict). No runtime dependency on any network API. `.env.example` is present with placeholder values only, for example `VITE_OPTIONAL_FEATURE_KEY=your-key-here`. A `featureAvailable(name)` helper in `src/ui/StatusBanner.tsx` shows "key not set" for any optional feature whose variable is empty and never throws. `.gitignore` excludes `node_modules`, `dist` and `.env`. Application code must exceed 300 original lines and not be the Vite starter.

### DES-002: Language_File (`src/lang/`) (REQ-009, REQ-007, REQ-010, REQ-011, REQ-008)

A single exported object keyed by language code. Adding a language means adding one data entry.

```ts
interface LanguagePack {
  code: 'hi' | 'en' | 'mr' | string;
  numberWords: Record<string, number>;        // 'ek','एक','one' -> 1 ; 'sau','सौ' -> 100 (multiplier flagged)
  numberMultipliers: Record<string, number>;  // 'sau','सौ','don sau' parts -> 100
  devanagariDigits: Record<string, number>;   // '०'..'९'
  commands: {
    yes: string[]; no: string[]; delete: string[]; balanceQuery: string[];
    paymentVerb: string[]; newCustomer: string[]; addMenu: string[]; addOrder: string[];
    cancel: string[];
  };
  connectors: string[];                       // 'aur','और','and',','
  currencyUnits: string[];                    // 'rupaye','rupees','रुपये','₹'
  fillerWords: string[];                      // 'ke','naam','pe','mein','ne', ...
  replies: Record<ReplyKey, ReplyTemplate>;   // see DES-014
}
interface Language_File { packs: LanguagePack[]; }
```

Item and customer synonyms live on the Ledger data (`MenuItem.synonyms`, `Customer.synonyms`, REQ-002.4, REQ-011) and are seeded from `preload.ts`. Generic synonym tables (for example Marathi "don") live in the pack. The parser merges all packs at load, so it never branches on language. Marathi number words (including "don" = 2) and Marathi commands are entries in `mr.ts` (REQ-009.4).

Reply templates use `{placeholder}` tokens and have `devanagari` and `hinglish` text plus a `spoken` field (the Hinglish form by default). Exact strings required by requirements are stored verbatim, for example "Dobara bolein.", "Naya customer banayein?", "Ye item menu mein nahi hai", "Kuch sunai nahi diya, dobara bolein".

### DES-003: Normalizer (`parser/normalize.ts`) (REQ-008, REQ-007)

`normalize(text: string): string` is pure. Steps: Unicode NFC, lowercase Latin, replace Devanagari digits with ASCII, strip punctuation except `,` and `₹`, collapse whitespace, trim. Splits `₹200` to `₹ 200`. Idempotent.

### DES-004: Number parser (`parser/numbers.ts`) (REQ-007)

`parseNumber(tokens: string[], start: number, lang: MergedLexicon): { value: number; consumed: number } | null`. Handles ASCII and Devanagari digit strings of any length, number words 1-10, tens (bees 20, pachaas 50), "sau/सौ" as a multiplier (`do sau` 200, `paanch sau` 500, bare `sau` 100). Greedy longest match. Returns null if no number.

### DES-005: Fuzzy matcher (`parser/fuzzy.ts`) (REQ-011, REQ-018)

```ts
levenshtein(a: string, b: string): number
interface MatchResult<T> { kind: 'exact' | 'fuzzy' | 'ambiguous' | 'none'; match?: T; candidates?: T[]; }
resolve<T>(spoken: string, candidates: { item: T; names: string[] }[]): MatchResult<T>
threshold(name: string): number   // len <= 5 ? 1 : 2
```

Algorithm (exact-match-first rule):

1. Normalize spoken text and all candidate names (including synonyms in both scripts).
2. If the spoken text equals any name or synonym of exactly one candidate, return `exact` with no distance computation. (REQ-011.3, 011.4, 018.1: "Rohan" with Rohan and Rohit returns Rohan.)
3. If it equals names of two or more different candidates, return `ambiguous` with those candidates.
4. Else compute the minimum distance per candidate over its names. Keep candidates within `threshold(candidateName)`, where the length used is that of the compared name.
5. One survivor returns `fuzzy`. Two or more survivors returns `ambiguous` (REQ-018.2: "Rohin" matches Rohan and Rohit at distance 1). Zero returns `none`.

Devanagari names are compared on code points. Cross-script names rely on synonyms (Rohan/रोहन), not transliteration.

### DES-006: Parser (`parser/parse.ts`) (REQ-006, REQ-007, REQ-008, REQ-010, REQ-011, REQ-012, REQ-014, REQ-016, REQ-017, REQ-018, REQ-019)

```ts
function parse(text: string, ctx: ParserContext): Intent
interface ParserContext {
  menu: MenuItem[]; customers: Customer[]; entries: Entry[]; payments: Payment[];
  now: number;                       // epoch ms, injected; parser never reads the clock
  dialogueState: 'idle' | 'listening' | 'confirming' | 'disambiguating';
}
```

Pipeline: normalize, then classify in a fixed priority order, then extract.

1. If `dialogueState` is confirming or disambiguating, test yes/no/cancel command lists first (REQ-010.1, 010.2); in disambiguating also try to resolve a candidate name.
2. Command classification via the merged command lists: undo (`hata do`), balance (`kitna baaki`), new customer, add menu item, payment (payment verb or currency unit with a customer), add order (item match with quantity).
3. Entity extraction: split on connectors; for each segment read an optional quantity (DES-004) then an item phrase; resolve with DES-005. Missing quantity gives 1 and sets `quantityAssumed`. Customer phrase is text before filler words such as "ke naam pe", "ke khate mein", "ne".
4. Duplicate check for add_order (DES-007).
5. Anything unmatched returns `{ kind: 'unknown', text }`.

Pure: no I/O, no clock, equal inputs give equal outputs (REQ-006.3). Lives in `src/parser/`, separate from UI (REQ-006.4).

### DES-007: Duplicate detector (`parser/parse.ts`, helper `findDuplicate`) (REQ-016)

`findDuplicate(order, entries, now): { minutes: number } | null`. A match requires: same customerId; same multiset of (menuItemId, quantity); Entry status `active`; `now - entry.timestamp <= 30 * 60_000` (Duplicate_Window). Deleted or older entries never match. `minutes = Math.floor((now - ts) / 60000)`. The Intent carries `duplicate?: { minutes }`.

### DES-008: Ledger model and balance (`ledger/`) (REQ-002, REQ-003, REQ-024)

`balance(customerId, entries, payments): number` = sum of active Entry amounts minus sum of active Payment amounts. `orderAmount(items)` = sum of quantity times unitPrice. `todayRecords(now, entries, payments)` returns records on the local day of `now`, sorted by timestamp. `lastRecords(customerId, n=5)` includes payments and deleted records (REQ-013.2). `undoTarget(entries, payments)` returns the newest active record across both lists or null. All pure.

### DES-009: Storage layer (`storage/ledgerStore.ts`) (REQ-002)

```ts
load(): { ledger: Ledger; resetNotice: boolean }
save(ledger: Ledger): void
resetToPreload(): Ledger
```

Key `voiceUdhaar.ledger.v1`, value is JSON with a `version` field. `load` returns Preload_Data when storage is empty (REQ-002.1), the stored data when valid (002.3), and Preload_Data with `resetNotice: true` when JSON is unreadable or fails a structural validator (002.5). `save` runs on every Ledger change via the hook (002.2). If `setItem` throws (quota or private mode) the hook keeps in-memory state and shows a non-blocking warning. "Reset demo data" requires a confirm step, then calls `resetToPreload` (002.6). Prices and names come only from the stored Ledger (002.4); `preload.ts` is the only file with literal prices.

### DES-010: Dialogue state machine (`dialogue/transition.ts`) (REQ-021, REQ-010, REQ-012, REQ-013, REQ-014, REQ-015, REQ-016, REQ-017, REQ-018, REQ-019, REQ-020)

```ts
type DialogueState =
  | { name: 'idle' }
  | { name: 'listening' }
  | { name: 'confirming'; pending: PendingAction }
  | { name: 'disambiguating'; pending: PendingAction; candidates: Customer[] };

type PendingAction =
  | { kind: 'order'; order: OrderDraft; step: 'duplicate' | 'final' }
  | { kind: 'payment'; payment: PaymentDraft }
  | { kind: 'undo'; target: RecordRef }
  | { kind: 'new_customer'; name: string; thenResume?: Intent }
  | { kind: 'add_menu_item'; name: string; price: number }
  | { kind: 'low_confidence'; heard: string };

type DialogueEvent =
  | { type: 'MIC_TAP' } | { type: 'MIC_STOP' } | { type: 'SILENCE_TIMEOUT' }
  | { type: 'FINAL_TRANSCRIPT'; text: string; confidence?: number }
  | { type: 'TYPED_TEXT'; text: string } | { type: 'INTENT'; intent: Intent }
  | { type: 'YES' } | { type: 'NO' } | { type: 'CHOOSE'; customerId: string };

type Effect =
  | { type: 'speak'; replyKey: ReplyKey; params: Record<string, string|number> }
  | { type: 'show'; replyKey: ReplyKey; params: Record<string, string|number> }
  | { type: 'commit'; action: PendingAction } | { type: 'chime' }
  | { type: 'startListening' } | { type: 'stopListening' };

function transition(state: DialogueState, event: DialogueEvent, ctx: MachineContext):
  { state: DialogueState; effects: Effect[] }
```

Exactly four state names (REQ-021.1). `transition` is total, deterministic and pure (021.6). It receives already-parsed Intents; the hook calls `parse` with the current state first, so yes/no work in confirming (REQ-010.1, 010.2).

Transition table (abridged):

| From | Event | To | Effects |
|------|-------|----|---------|
| idle | MIC_TAP | listening | startListening |
| listening | MIC_TAP / MIC_STOP | idle | stopListening |
| listening | SILENCE_TIMEOUT | idle (mic ready) | speak silence prompt |
| listening/idle | FINAL_TRANSCRIPT, conf < 0.6 | confirming(low_confidence) | speak "Maine suna: {text}. Sahi hai?" |
| listening/idle | FINAL_TRANSCRIPT / TYPED_TEXT, conf ok | per Intent | see below |
| idle | INTENT add_order, no duplicate | confirming(order, final) | speak read-back |
| idle | INTENT add_order, duplicate | confirming(order, duplicate) | speak duplicate warning |
| confirming(order, duplicate) | YES | confirming(order, final) | speak read-back |
| confirming(order, duplicate) | NO | idle | speak "Dobara bolein." |
| confirming(order, final) | YES | idle | commit, chime |
| confirming(any) | NO | idle | speak "Dobara bolein." |
| confirming(low_confidence) | YES | idle, then re-dispatch heard text | none (hook calls parse) |
| confirming(low_confidence) | NO | idle | none |
| idle | INTENT balance_query | idle | speak + show balance, last 5 |
| idle | INTENT undo_last | confirming(undo) or idle | read-back, or "nothing to remove" |
| idle | INTENT customer ambiguous | disambiguating | speak "Rohan ya Rohit?" |
| disambiguating | CHOOSE | confirming per resumed Intent | read-back |
| idle | INTENT customer unknown | confirming(new_customer, thenResume) | speak "Naya customer banayein?" |
| confirming/disambiguating | any other input | same state | repeat question (REQ-021.5) |

Confidence rule lives in one function `meetsThreshold(c?: number): boolean`, returning true when `c` is `undefined`, `0` or NaN, else `c >= 0.6` (REQ-020.2, 020.5). Missing info: no customer gives a "which customer" prompt, no payment amount gives an "amount" prompt, and state stays idle (REQ-019.3, 019.4). Unknown item speaks "Ye item menu mein nahi hai" plus menu names (019.2).

The machine ignores `FINAL_TRANSCRIPT` while a `speaking` flag in `MachineContext` is true (REQ-020.6); the recognizer is also paused during speech (DES-012).

### DES-011: Recognizer wrapper (`speech/recognizer.ts`) (REQ-005, REQ-020, REQ-023)

```ts
interface Recognizer {
  supported: boolean;
  start(lang?: 'hi-IN' | 'en-IN'): void;
  stop(): void;
  on(handlers: { interim(t: string): void; final(t: string, conf?: number): void;
                 error(kind: RecognizerError): void; end(): void }): void;
}
```

- Uses `window.SpeechRecognition ?? window.webkitSpeechRecognition`; `interimResults = true`, `continuous = false`, `maxAlternatives = 1`.
- Starts with `hi-IN`. On start failure or `language-not-supported` it retries once with `en-IN`; a second failure surfaces an error (REQ-005.2).
- Silence timer: a 5000 ms timer starts on `start`; it is cleared on the first interim or final result. On expiry the wrapper calls `stop` and emits `SILENCE_TIMEOUT`; the mic stays ready (REQ-020.1). `no-speech` errors map to the same event.
- `not-allowed` or `service-not-allowed` maps to `permission-denied` and triggers Fallback_Mode (REQ-023.2).
- Final results pass the confidence untouched; the `meetsThreshold` rule interprets it.
- Mic input is not started while `speaker.isSpeaking()`; the hook calls `recognizer.stop()` before each `speak` and restarts only after `onend` of the utterance (REQ-020.6).

### DES-012: Speaker wrapper (`speech/speaker.ts`) (REQ-022, REQ-020)

```ts
speak(text: string, opts?: { onEnd?(): void }): void
isSpeaking(): boolean
hasHindiVoice(): boolean
```

Picks the first voice whose `lang` starts with `hi` (`hi-IN` preferred), re-evaluated on the `voiceschanged` event. If none exists, `speak` is a no-op, `hasHindiVoice()` is false, and the UI shows the reply as text with a "no Hindi voice" message (REQ-022.3). Every reply is shown on screen regardless of voice (022.4). Utterance `lang` is `hi-IN`.

### DES-013: Capability detection and Fallback_Mode (`speech/capabilities.ts`) (REQ-023)

`detectCapabilities(win)` returns `{ recognitionSupported, secureContext, hasHindiVoice }`. `secureContext` is `window.isSecureContext || hostname is localhost/127.0.0.1`. Fallback_Mode is on when recognition is unsupported or permission is denied. If the origin is insecure and non-localhost, the banner reads that the microphone requires HTTPS or localhost (023.3). In Fallback_Mode and whenever a confirmation is pending, tap buttons (Haan, Nahi, candidates) are visible (023.4, 023.6). The Typed_Input_Box and tap buttons drive the full flow through the same `parse` + `transition` path (023.5, REQ-004.11).

### DES-014: Reply templates (`lang/replies.ts`) (REQ-009, REQ-004, REQ-012, REQ-016, REQ-018, REQ-019, REQ-020, REQ-022)

`renderReply(key, params, lang): { devanagari: string; hinglish: string; spoken: string }`. Missing params throw in tests and fall back to empty string in production. Key examples with required exact text:

- `orderReadback`: "{customer} ke khate mein {itemsText}, {amount} rupaye. Kul baaki {balance} rupaye. Sahi hai?"
- `duplicateWarning`: "{customer} ke naam pe yehi order {minutes} minute pehle likha tha. Dobara jodna hai?"
- `quantityAssumed`: appended to the read-back, saying quantity 1 was assumed (REQ-007).
- `rejected`: "Dobara bolein."; `newCustomerPrompt`: "Naya customer banayein?"; `unknownItem`: "Ye item menu mein nahi hai" plus menu names; `silence`: "Kuch sunai nahi diya, dobara bolein"; `lowConfidence`: "Maine suna: {text}. Sahi hai?"; `disambiguate`: "{a} ya {b}?"; `listening`: "सुन रहा हूँ… / Sun raha hoon…".

### DES-015: UI components and theme (REQ-004, REQ-005, REQ-012, REQ-013, REQ-015, REQ-020, REQ-023, REQ-024)

Single screen, top to bottom: StatusBanner, ConfirmationCard or ChoiceButtons (when pending), reply area, EntriesList, TryList, TypedInput, with MicButton fixed at the bottom and Transcript directly above it.

| Component | Behavior |
|-----------|----------|
| MicButton | At least 96x96 px; pulse animation and "सुन रहा हूँ… / Sun raha hoon…" while listening; tap while listening stops (REQ-005.3, 005.6) |
| Transcript | Shows interim then final text above the mic (005.4) |
| ConfirmationCard | Customer, items with quantity, amount, new balance; "हाँ / Haan" and "दोबारा बोलें / Dobara bolein" buttons; green tick and chime on save (REQ-012) |
| ChoiceButtons | Large candidate buttons for disambiguation; Haan/Nahi for new customer and low confidence |
| EntriesList | Today's Entries and Payments with customer, items, amount, time, status, running balance; deleted rows labelled "हटाया / deleted" with deletion time; updates from state without reload (REQ-024, 015.3) |
| BalanceView | Balance plus last 5 records incl. payments and deleted (REQ-013) |
| TryList | 10 example phrases; tap submits via the same path as typed text (REQ-004.8, 004.9) |
| TypedInput | Text field plus submit button (004.10, 004.11) |
| ResetButton | "Reset demo data" with confirm step (REQ-002.6) |

Visual rules: base font at least 18px; every label Devanagari primary with smaller English beneath; every reply Devanagari with Hinglish beneath (004.7). Warm yellow-orange palette with text/background contrast of at least 4.5:1, defined as CSS variables and verified by a unit test that computes WCAG contrast. Layout is flex-column with `max-width: 100%`, `overflow-x: hidden`, and no fixed widths above 360px.

### DES-016: App hook and effect runner (`hooks/useVoiceUdhaar.ts`) (REQ-005, REQ-012, REQ-020, REQ-021)

Holds `ledger`, `dialogueState`, `speaking`, `fallbackMode`. For each input (final transcript, typed text, tap) it: checks confidence (`meetsThreshold`), calls `parse(text, ctx)` with `now = Date.now()` (the only clock read), calls `transition`, then runs effects: `speak` via speaker, `commit` via ledger operations plus `save`, `chime` via a short Web Audio beep (no asset). `commit` is reachable only from the YES transition (REQ-012.5).

### DES-017: Build, Docker and packaging (REQ-026)

- `package.json` scripts: `dev` (vite), `build` (tsc && vite build), `test` (`vitest --run`, no watch).
- Multi-stage `Dockerfile`: stage 1 `node:20-alpine` runs `npm ci` and `npm run build`; stage 2 `nginx:alpine` copies `dist` to `/usr/share/nginx/html` and a custom `nginx.conf` (`listen 80`, `try_files $uri /index.html`) replacing the default config, so the default nginx page never shows.
- `docker-compose.yml`: one service with `build: .` and `ports: ["3000:80"]`.
- `.dockerignore` excludes `node_modules` and `dist`.
- Vite `base` is `/` and `index.html` title and root are Voice Udhaar, not the starter.

### DES-018: Documentation (REQ-027)

`README.md` sections: What it is; Run with Docker (`docker compose up --build`, port 3000); Run with npm (`npm install && npm run dev`); Browser support (Chrome on Android; microphone requires HTTPS or localhost); 60-second demo script (order, balance, payment, undo, duplicate guard, setup by voice); Adding a language (create `src/lang/<code>.ts` exporting a `LanguagePack` and register it in `lang/index.ts`; no parser change).

## Data Models

```ts
interface Customer { id: string; name: string; synonyms: string[]; }       // 'Rohan' + ['रोहन']
interface MenuItem { id: string; name: string; price: number; synonyms: string[]; }
interface OrderLine { menuItemId: string; name: string; quantity: number; unitPrice: number; }
interface Entry {
  id: string; customerId: string; items: OrderLine[]; amount: number;
  timestamp: number; status: 'active' | 'deleted'; deletedAt?: number;
}
interface Payment {
  id: string; customerId: string; amount: number;
  timestamp: number; status: 'active' | 'deleted'; deletedAt?: number;
}
interface Ledger { version: 1; customers: Customer[]; menu: MenuItem[]; entries: Entry[]; payments: Payment[]; }

type Intent =
  | { kind: 'add_order'; customer: CustomerRef; lines: ParsedLine[];
      quantityAssumed: boolean; duplicate?: { minutes: number } }
  | { kind: 'payment'; customer: CustomerRef; amount: number | null }
  | { kind: 'balance_query'; customer: CustomerRef }
  | { kind: 'undo_last' }
  | { kind: 'confirm_yes' } | { kind: 'confirm_no' }
  | { kind: 'new_customer'; name: string }
  | { kind: 'add_menu_item'; name: string; price: number }
  | { kind: 'unknown'; text: string; reason?: 'unknown_item' | 'missing_customer' | 'missing_amount';
      unmatched?: string };

type CustomerRef =
  | { status: 'resolved'; customerId: string }
  | { status: 'ambiguous'; candidates: string[] }
  | { status: 'unknown'; spoken: string }
  | { status: 'missing' };
```

Preload_Data (in `ledger/preload.ts`): menu shikanji 30 (synonyms shikanjvi, शिकंजी, nimbu pani, नींबू पानी), sandwich 50 (सैंडविच, sandvich, sandwitch), cold coffee 60, water 20; customers Rohan (रोहन), Rohit (रोहित), Aman (अमन), Priya (प्रिया), Sharma ji (शर्मा जी).

Stored record invariants: `amount === sum(quantity * unitPrice)` for entries; `timestamp` is epoch ms; `deletedAt` is present iff `status === 'deleted'` (REQ-002.7, 015.2).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

PBT applies to the pure core (parser, numbers, fuzzy matching, balance, state machine, storage validation, reply rendering). It does not apply to React layout, Docker packaging, README content or browser speech behavior; those use example, smoke and mock-based tests (see Testing Strategy).

Redundancy review: criteria 2.2, 2.3 and 2.7 merge into one round-trip property. 3.1, 3.2 and 14.3 merge into one balance property. 12.4, 12.5, 10.4, 16.4 and 17.3 merge into one confirm-before-write property. 11.3, 11.4 and 18.1 merge into one exact-match-first property. 20.2 and 20.5 merge into one confidence property. 21.4 and 13.3 merge into one return-to-idle property. 7.1, 7.2 and 7.4 merge into one number property.

### Property 1: Ledger storage round trip

*For any* valid Ledger (customers, menu, entries with items, amounts, timestamps and statuses, payments), saving it and then loading it SHALL return an equal Ledger with `resetNotice` false.

**Validates: Requirements 2.2, 2.3, 2.7** (DES-009)

### Property 2: Malformed storage resets to preload

*For any* stored string that is not valid Ledger JSON (arbitrary text, truncated JSON, wrong shapes, wrong version), `load` SHALL return the Preload_Data with `resetNotice` true and SHALL NOT throw.

**Validates: Requirements 2.5** (DES-009)

### Property 3: Balance equals active entries minus active payments

*For any* set of entries and payments with arbitrary statuses and any customer, `balance` SHALL equal the sum of that customer's active Entry amounts minus the sum of that customer's active Payment amounts, and marking any record deleted SHALL change the balance by exactly that record's signed amount. Confirming a payment of amount `a` SHALL reduce the balance by `a`.

**Validates: Requirements 3.1, 3.2, 14.3** (DES-008)

### Property 4: Order amount is the sum of quantity times price and uses stored prices

*For any* menu with arbitrary prices and any order lines, `orderAmount` SHALL equal the sum of `quantity * unitPrice`, and the parsed unit prices SHALL come from the supplied menu, so changing a menu price changes the amount accordingly.

**Validates: Requirements 3.4, 2.4, 12.6** (DES-006, DES-008)

### Property 5: Parser is deterministic

*For any* transcript and any parser context, calling `parse` twice with equal inputs SHALL return deeply equal Intents, and the inputs SHALL be unchanged afterwards.

**Validates: Requirements 6.1, 6.3** (DES-006)

### Property 6: Text without known words yields unknown

*For any* string built only from tokens that are absent from every language pack, the menu and the customers, `parse` SHALL return an Intent of kind `unknown`.

**Validates: Requirements 6.5** (DES-006)

### Property 7: Number parsing is script independent

*For any* integer `n` from 1 to 9999, parsing its ASCII digit string and its Devanagari digit string SHALL both return `n`. *For any* number word in the Language_File, parsing it SHALL return its mapped value in every script listed for it, and compound hundreds (`<1..9> sau`) SHALL return `k * 100`.

**Validates: Requirements 7.1, 7.2, 7.3, 7.4** (DES-004)

### Property 8: Missing quantity defaults to one and sets the flag

*For any* order whose item segments carry no quantity, the Intent SHALL have quantity 1 for those lines and `quantityAssumed` true. *For any* order where every line has an explicit quantity, `quantityAssumed` SHALL be false.

**Validates: Requirements 7.6** (DES-006)

### Property 9: Same order in any script gives the same Intent

*For any* customer, item and quantity drawn from the ledger, rendering the order in Devanagari, in Roman Hinglish, and in a mixed-script form SHALL parse to Intents with the same customer, item ids and quantities.

**Validates: Requirements 8.1, 8.2, 11.1, 11.2** (DES-006, DES-002)

### Property 10: Multiple items are all extracted

*For any* list of 1 to 5 distinct menu items with quantities, joined by any mix of "aur", "और", "and" and ",", `parse` SHALL return an add_order Intent containing exactly those items and quantities.

**Validates: Requirements 8.3** (DES-006)

### Property 11: Normalization is idempotent and invariant to case, punctuation and spacing

*For any* string `s`, `normalize(normalize(s)) == normalize(s)`, and for any string, changing Latin letter case, adding surrounding whitespace or adding trailing punctuation SHALL NOT change the normalized form.

**Validates: Requirements 8.4** (DES-003)

### Property 12: Yes and no words map to confirm intents while confirming

*For any* word in the Language_File yes list (haan, हाँ, sahi, सही, yes, plus pack entries) and any case or padding, `parse` in the confirming state SHALL return `confirm_yes`. *For any* word in the no list (nahi, नहीं, galat, गलत, cancel, no, plus pack entries) it SHALL return `confirm_no`.

**Validates: Requirements 10.1, 10.2** (DES-006, DES-002)

### Property 13: Exact match wins and skips fuzzy matching

*For any* customer or menu item name or synonym in the ledger (including pairs such as Rohan and Rohit), resolving that exact text SHALL return `exact` with that entity, SHALL NOT return `ambiguous`, and SHALL return the same result regardless of other entities that are within the fuzzy threshold.

**Validates: Requirements 11.3, 11.4, 18.1** (DES-005)

### Property 14: Fuzzy acceptance follows the length threshold

*For any* known name and any string with no exact match, resolution SHALL accept a candidate only if its Levenshtein distance is at most 1 when the name has 5 or fewer characters, or at most 2 when longer. When two or more candidates are accepted, the result SHALL be `ambiguous` listing all of them. When none is accepted, the result SHALL be `none`.

**Validates: Requirements 11.5, 11.6, 18.2** (DES-005)

### Property 15: Levenshtein is a metric

*For any* strings `a`, `b`, `c`: `d(a,a)=0`, `d(a,b)=d(b,a)`, `d(a,b)=0` only if `a=b`, `d(a,c) <= d(a,b)+d(b,c)`, and `d(a,b) <= max(len a, len b)`.

**Validates: Requirements 11.5** (DES-005)

### Property 16: Confidence rule

*For any* confidence value `c`, `meetsThreshold(c)` SHALL be true when `c` is undefined, 0 or NaN, true when `c >= 0.6`, and false when `0 < c < 0.6`.

**Validates: Requirements 20.2, 20.5** (DES-010)

### Property 17: Nothing is saved without confirmation

*For any* sequence of dialogue events, a `commit` effect SHALL be emitted only by a YES event from a confirming state whose pending action is final (not a duplicate warning or low-confidence prompt), and every NO event SHALL discard the pending action, emit the "Dobara bolein." reply with no commit, and move to idle.

**Validates: Requirements 12.3, 12.4, 12.5, 10.4, 16.3, 16.4, 17.3** (DES-010)

### Property 18: Return to idle clears pending action

*For any* dialogue state and event that saves or discards a pending action, or that answers a balance query, the resulting state SHALL be `idle` with no pending action.

**Validates: Requirements 21.4, 13.3** (DES-010)

### Property 19: Off-script input in confirming or disambiguating repeats the question

*For any* event that is not yes, no, a valid candidate choice, cancel or mic control, applying it in `confirming` or `disambiguating` SHALL leave the state unchanged and emit a repeat-question reply.

**Validates: Requirements 21.5** (DES-010)

### Property 20: Transcripts are ignored while speaking

*For any* final transcript event received while the machine context has `speaking = true`, the state SHALL be unchanged and no effects SHALL be emitted.

**Validates: Requirements 20.6** (DES-010, DES-011)

### Property 21: Duplicate detection window

*For any* active Entry with the same customer and the same multiset of (item, quantity) as a new order, `parse` SHALL set `duplicate.minutes = floor(elapsed/60000)` when elapsed is at most 30 minutes, and SHALL NOT set `duplicate` when elapsed exceeds 30 minutes, when the Entry is deleted, or when customer, items or quantities differ.

**Validates: Requirements 16.1, 16.5, 16.6** (DES-007)

### Property 22: Undo targets the newest active record and soft-deletes it

*For any* ledger with at least one active record, the undo target SHALL be the active Entry or Payment with the greatest timestamp. Confirming SHALL set its status to `deleted` with `deletedAt` set, SHALL NOT remove it from the list, and SHALL leave all other records unchanged. With no active record, no pending action SHALL be created.

**Validates: Requirements 15.1, 15.2, 15.3, 15.4** (DES-008, DES-010)

### Property 23: Last five records include payments and deleted ones

*For any* customer, `lastRecords(customerId, 5)` SHALL return the 5 most recent records (Entries, Payments, active or deleted) for that customer in descending time order, or all of them if fewer than 5.

**Validates: Requirements 13.2** (DES-008)

### Property 24: Today's list contains exactly today's records

*For any* set of records and any `now`, `todayRecords` SHALL contain exactly the records whose local calendar day equals that of `now`, sorted by timestamp.

**Validates: Requirements 24.1** (DES-008)

### Property 25: Disambiguation resumes the original intent

*For any* ambiguous order or payment Intent with candidates and any chosen candidate, the CHOOSE event SHALL produce a pending action identical to the one produced by the same Intent with that customer resolved directly.

**Validates: Requirements 18.4** (DES-010)

### Property 26: Setup never creates duplicates

*For any* ledger and any new customer or menu item name that matches an existing name or synonym (case and script insensitive), applying the setup action SHALL leave the ledger unchanged and produce an "already exists" reply.

**Validates: Requirements 17.4** (DES-008, DES-010)

### Property 27: Replies contain their parameters

*For any* order or payment draft, the rendered read-back SHALL contain the customer name, each item name with quantity, the amount and the resulting balance, and SHALL contain the quantity-assumed note exactly when `quantityAssumed` is true. Every reply SHALL have non-empty Devanagari and Hinglish forms.

**Validates: Requirements 12.1, 12.2, 14.1, 14.2, 7.7, 4.7, 22.4** (DES-014)

## Error Handling

| Condition | Source | Handling | REQ |
|-----------|--------|----------|-----|
| localStorage empty | storage | Load Preload_Data silently | 002 |
| Stored JSON unreadable or invalid shape | storage | Load Preload_Data, show "data was reset" notice | 002 |
| `setItem` throws (quota, private mode) | storage | Keep in-memory ledger, show non-blocking warning | 002 |
| Recognition unsupported | recognizer | Message and Fallback_Mode | 023 |
| `not-allowed` / `service-not-allowed` | recognizer | Message and Fallback_Mode | 023 |
| `language-not-supported` or start failure with hi-IN | recognizer | One retry with en-IN, then error message | 005 |
| `no-speech` or 5 s with no result | recognizer/hook | Speak "Kuch sunai nahi diya, dobara bolein", mic stays ready | 020 |
| Insecure non-localhost origin | capabilities | Message that the microphone requires HTTPS or localhost | 023 |
| Confidence below 0.6 | machine | Read back heard text, ask yes/no | 020 |
| Confidence 0 or undefined | machine | Treated as meeting the threshold | 020 |
| No Hindi voice | speaker | Text-only replies and a "no Hindi voice" message | 022 |
| Unknown item | parser | Speak "Ye item menu mein nahi hai", list menu names | 019 |
| Missing customer or amount | parser/machine | Ask for it; stay idle | 019 |
| Unknown customer | parser/machine | "Naya customer banayein?" with tap buttons | 018 |
| Ambiguous customer | parser/machine | Disambiguation state with candidate buttons | 018 |
| Undo with no active record | machine | Tell user there is nothing to remove | 015 |
| Duplicate setup name | machine | Tell user it already exists, no write | 017 |
| Unrecognized text | parser | `unknown` Intent, speak a "dobara bolein" style prompt | 006 |
| Unexpected exception in hook | UI | Error boundary shows reset-to-idle message; ledger untouched | 012 |
| Recognizer fires during speech | hook/machine | Mic stopped before `speak`; late results dropped | 020 |

The parser never throws on any string input; it returns `unknown` instead.

## Testing Strategy

### Approach

- Test runner: Vitest, run once with `npm test` mapped to `vitest --run` (REQ-025.4). Environment `node` for core tests, `jsdom` for UI tests.
- Property-based library: fast-check. Do not hand-roll a PBT engine.
- Each correctness property above is implemented as a single fast-check test with at least 100 runs (`numRuns: 100` or more).
- Tag format in test titles or a comment: `Feature: voice-udhaar, Property N: <text>`. Each test also carries its REQ tag in the title (for example `[REQ-016]`), plus `describe` blocks per REQ (REQ-025.5).
- Unit tests cover examples, edge cases and error conditions; property tests cover universal behavior. Keep unit tests focused.

### Test inputs by script (REQ-025.1, REQ-025.2)

| Case | Devanagari | Roman Hinglish | Mixed |
|------|-----------|----------------|-------|
| Order | "रोहन के नाम पे तीन शिकंजी और एक सैंडविच" | "Rohan ke naam pe 3 shikanji aur 1 sandwich" | "Rohan ke khate mein तीन shikanji aur 1 सैंडविच" |
| Order, no joiner words | "तीन शिकंजी, एक सैंडविच" | "teen shikanji, ek sandvich" | "teen शिकंजी, ek sandwich" |
| Payment | "रोहन ने दो सौ रुपये दिए" | "Rohan ne do sau rupaye diye" | "Rohan ne ₹200 diye" |
| Payment (digits) | "रोहन ने २०० रुपये दिए" | "Rohan ne 200 rupaye diye" | "Rohan ne २०० rupees diye" |
| Balance | "रोहन कितना बाकी" | "Rohan kitna baaki" | "Rohan कितना baaki" |
| Undo | "हटा दो" | "hata do" | "last wala hata do" |
| Setup | "नया ग्राहक अमित" | "Naya customer, Amit" | "Menu mein chai add karo, 15 rupaye" |
| Marathi | "रोहन ला दोन शिकंजी" | "Rohan la don shikanji" | n/a |
| Similar names | n/a | "Rohin ke naam pe 1 shikanji" (ambiguous), "Rohan" (exact) | n/a |
| Unknown item | n/a | "Rohan ke naam pe 2 pizza" | n/a |
| Missing quantity | "रोहन शिकंजी" | "Rohan ke naam pe shikanji" | n/a |

### Unit and example tests by area

- Parser: number words 1-10, tens and hundreds (das, bees, pachaas, sau, do sau, paanch sau), mixed language, duplicate detection at 29, 30 and 31 minutes, similar names, unknown item, missing quantity, payment, undo, new customer, add menu item, 140 rupee order, "Rohan ne do sau rupaye diye" gives payment 200.
- Dialogue machine: every row of the transition table, the dispatch of yes/no per state, low-confidence flow, silence flow, speaking guard.
- Balance and ledger operations: formula, soft delete, last 5, today's list.
- Levenshtein: known pairs (kitten/sitting = 3), empty strings, Devanagari strings.
- Storage: empty, valid, corrupt, quota error (mocked `localStorage`), reset.
- Speech layer with mocked `SpeechRecognition` and `speechSynthesis`: hi-IN start, en-IN retry, 5 s silence timeout using fake timers, permission denied, no Hindi voice, `voiceschanged` re-selection.
- Capabilities: unsupported browser, insecure origin, localhost allowed.
- UI (React Testing Library): confirmation card fields, Haan/Nahi buttons present during any pending confirmation, candidate buttons, Try-saying list of 10 and tap submission, typed input uses the same path, entries list updates after save, deleted label, 96 px mic target via CSS value, font-size tokens at least 18 px, contrast calculation of palette tokens at least 4.5:1, Devanagari plus English labels.
- Static checks (Vitest tests that read files): `src/parser`, `src/dialogue` and `src/ledger` contain no `localStorage`, `document`, `window` or `Date.now`; no Hindi/Marathi literals in parser and dialogue logic; `.env.example`, `.gitignore`, `Dockerfile`, `docker-compose.yml` and `nginx.conf` contain required lines.
- Smoke (manual or CI): `npm install && npm run dev`, then `docker compose up --build` shows Voice Udhaar on `http://localhost:3000`.

### Property test generators

- `arbLedger`: customers with distinct names and synonyms, menu with positive integer prices, entries and payments with random statuses and timestamps.
- `arbNumber`: integers 1-9999 with a number-to-words renderer using the Language_File.
- `arbOrder`: customer plus 1-5 distinct items with quantities 1-20 and a script renderer (`devanagari`, `roman`, `mixed`).
- `arbNonLexiconText`: strings from a restricted alphabet checked to avoid every lexicon token.
- `arbEvent`: random dialogue events and states for machine properties.

### PBT-not-applicable areas

React layout and styling, Docker and nginx packaging, README content, and live browser speech APIs are verified by example, static and smoke tests, not property tests.

## Traceability Matrix (REQ to DES)

| REQ | DES |
|-----|-----|
| REQ-001 | DES-001 |
| REQ-002 | DES-009, DES-008, DES-015 |
| REQ-003 | DES-008, DES-015 |
| REQ-004 | DES-015, DES-014 |
| REQ-005 | DES-011, DES-015, DES-016 |
| REQ-006 | DES-006, DES-003 |
| REQ-007 | DES-004, DES-006, DES-014 |
| REQ-008 | DES-003, DES-006 |
| REQ-009 | DES-002, DES-014 |
| REQ-010 | DES-002, DES-006, DES-010 |
| REQ-011 | DES-005, DES-002 |
| REQ-012 | DES-010, DES-014, DES-015, DES-016 |
| REQ-013 | DES-008, DES-010, DES-015 |
| REQ-014 | DES-010, DES-014, DES-008 |
| REQ-015 | DES-008, DES-010, DES-015 |
| REQ-016 | DES-007, DES-010, DES-014 |
| REQ-017 | DES-006, DES-010 |
| REQ-018 | DES-005, DES-010, DES-015 |
| REQ-019 | DES-006, DES-010, DES-014 |
| REQ-020 | DES-010, DES-011, DES-012 |
| REQ-021 | DES-010 |
| REQ-022 | DES-012, DES-014 |
| REQ-023 | DES-013, DES-015 |
| REQ-024 | DES-008, DES-015 |
| REQ-025 | Testing Strategy |
| REQ-026 | DES-017, DES-001 |
| REQ-027 | DES-018 |

Every DES is traced to at least one REQ above. TSK and TEST links are added in the tasks phase.
