# Requirements Document

## Introduction

Voice Udhaar is a voice-first credit (udhaar) ledger for small shops and food stalls in India, built for a hackathon. The demo user is Naveen, who runs a shikanji and sandwich stall near a badminton court. He has wet or busy hands and works in a noisy place. Customers shout orders in Hinglish, some with Marathi accents, and Naveen repeats each order to the phone.

The app is a client-only React + Vite + TypeScript single-page application. It has no backend, no secret keys, no `.env` file and no paid APIs. It uses the browser Web Speech API for recognition and speech synthesis. Data is persisted in localStorage. Hindi and Hinglish are the primary languages. English is secondary. Marathi and other regional words are a bonus delivered through the same synonym lists.

Every REQ below is expected to trace to at least one DES, TSK and TEST in the later design and task documents.

## Glossary

- **Voice_Udhaar_App**: The single-screen React web application described in this document.
- **Parser**: A pure function that takes transcript text and ledger context and returns a structured Intent. It performs no I/O.
- **Intent**: The structured parser output. Its kinds are add_order, payment, balance_query, undo_last, confirm_yes, confirm_no, new_customer, add_menu_item, and unknown.
- **Language_File**: The single module that holds all words, phrases, number words, command words, synonyms and spoken reply templates for every supported language.
- **Dialogue_Machine**: The state machine with the states idle, listening, confirming and disambiguating.
- **Ledger**: The collection of Customers, Menu_Items, Entries and Payments held in localStorage.
- **Entry**: A ledger record with customer, items, amount, timestamp and status (active or deleted).
- **Payment**: A ledger record of money received from a customer, with customer, amount, timestamp and status (active or deleted).
- **Balance**: The sum of the amounts of active Entries minus the sum of the amounts of active Payments for a customer.
- **Menu_Item**: A named, priced product with a list of synonyms.
- **Confirmation_Card**: The on-screen card that shows a pending action and awaits yes or no.
- **Typed_Input_Box**: The small text field that sends text to the same Parser as speech.
- **Speech_Recognizer**: The browser SpeechRecognition (or webkitSpeechRecognition) interface.
- **Speech_Speaker**: The browser speechSynthesis interface.
- **Confidence_Threshold**: The recognition confidence value of 0.6.
- **Duplicate_Window**: The 30-minute period used for duplicate order detection.
- **Hinglish**: Hindi written in Roman letters, mixed with English words.
- **Fallback_Mode**: The mode in which replies are shown as text and large tap buttons replace voice input.
- **Preload_Data**: The initial demo data: menu shikanji 30, sandwich 50, cold coffee 60, water 20; customers Rohan, Rohit, Aman, Priya, Sharma ji.

## Requirements

### Requirement 1: Application startup and keyless operation (REQ-001)

**User Story:** As a hackathon judge, I want the app to start and show the main screen with no setup, so that I can evaluate it immediately.

#### Acceptance Criteria

1. WHEN the Voice_Udhaar_App is opened, THE Voice_Udhaar_App SHALL render the main screen without requiring a secret key, a `.env` file, or a network call to a paid API.
2. WHERE an optional feature requires a key that is not set, THE Voice_Udhaar_App SHALL display a "key not set" message for that feature and continue to run.
3. THE Voice_Udhaar_App SHALL perform all processing in the browser with no backend service.
4. WHERE environment variables are used by the project, THE repository SHALL contain a `.env.example` file with placeholder values.

### Requirement 2: Local data persistence and preload (REQ-002)

**User Story:** As a shopkeeper, I want my menu, customers and entries saved on my phone, so that my ledger survives closing the browser.

#### Acceptance Criteria

1. WHEN the Voice_Udhaar_App starts with an empty localStorage, THE Voice_Udhaar_App SHALL load the Preload_Data into localStorage.
2. WHEN the Ledger changes, THE Voice_Udhaar_App SHALL write the Menu_Items, Customers, Entries and Payments to localStorage.
3. WHEN the Voice_Udhaar_App starts with existing localStorage data, THE Voice_Udhaar_App SHALL load that data instead of the Preload_Data.
4. THE Voice_Udhaar_App SHALL read menu prices and customer names from the stored Ledger data and SHALL NOT hardcode them in parser or flow logic.
5. IF the stored data is unreadable or malformed, THEN THE Voice_Udhaar_App SHALL load the Preload_Data and display a message that the data was reset.
6. WHEN the user taps the "Reset demo data" button and confirms, THE Voice_Udhaar_App SHALL replace all stored data with the Preload_Data.
7. THE Voice_Udhaar_App SHALL store each Entry with customer, items (name, quantity, unit price), amount, timestamp and status (active or deleted).

### Requirement 3: Balance calculation (REQ-003)

**User Story:** As a shopkeeper, I want an accurate running balance per customer, so that I know what each customer owes.

#### Acceptance Criteria

1. THE Ledger SHALL compute a customer Balance as the sum of active Entry amounts minus the sum of active Payment amounts.
2. WHEN an Entry or Payment is marked deleted, THE Ledger SHALL exclude it from the Balance.
3. THE Voice_Udhaar_App SHALL display a running Balance for each customer shown in today's entries list.
4. THE Voice_Udhaar_App SHALL calculate an order amount as the sum of quantity multiplied by unit price for each item in the order.

### Requirement 4: Single mobile-first screen and visual design (REQ-004)

**User Story:** As a shopkeeper with wet hands in a noisy place, I want one large, readable screen, so that I can operate the app quickly.

#### Acceptance Criteria

1. THE Voice_Udhaar_App SHALL present one screen with a mic button at the bottom, a live transcript above the mic button, and today's entries with running balances below the transcript.
2. THE Voice_Udhaar_App SHALL render all text at a font size of at least 18px.
3. THE Voice_Udhaar_App SHALL use a warm yellow-orange theme with a text-to-background contrast ratio of at least 4.5:1.
4. THE Voice_Udhaar_App SHALL render every label in Hindi (Devanagari) with a smaller English label beneath it.
5. THE Voice_Udhaar_App SHALL render the mic button with a touch target of at least 96px by 96px.
6. THE Voice_Udhaar_App SHALL lay out without horizontal scrolling at a viewport width of 360px.
7. THE Voice_Udhaar_App SHALL show each on-screen reply in Devanagari with Roman Hinglish text beneath it.
8. THE Voice_Udhaar_App SHALL show a "Try saying" list of 10 example phrases on the screen.
9. WHEN the user taps an example phrase in the "Try saying" list, THE Voice_Udhaar_App SHALL submit that phrase to the Parser.
10. THE Voice_Udhaar_App SHALL display the Typed_Input_Box on the main screen.
11. WHEN the user submits text in the Typed_Input_Box, THE Voice_Udhaar_App SHALL pass the text to the same Parser and Dialogue_Machine path used for speech.

### Requirement 5: Speech input and language priority (REQ-005)

**User Story:** As a shopkeeper, I want to speak in Hindi first, so that recognition works for how I and my customers talk.

#### Acceptance Criteria

1. WHEN the user taps the mic button in the idle state, THE Voice_Udhaar_App SHALL start the Speech_Recognizer with language hi-IN.
2. IF the Speech_Recognizer fails to start or reports a language error with hi-IN, THEN THE Voice_Udhaar_App SHALL retry once with language en-IN.
3. WHILE the Dialogue_Machine is in the listening state, THE Voice_Udhaar_App SHALL animate the mic button with a pulse and SHALL display "सुन रहा हूँ… / Sun raha hoon…".
4. WHILE the Speech_Recognizer is producing interim results, THE Voice_Udhaar_App SHALL display the interim transcript live above the mic button.
5. WHEN the Speech_Recognizer returns a final transcript, THE Voice_Udhaar_App SHALL pass the transcript and its confidence value to the Parser flow.
6. WHEN the user taps the mic button while listening, THE Voice_Udhaar_App SHALL stop the Speech_Recognizer and return to idle.

### Requirement 6: Parser purity and structure (REQ-006)

**User Story:** As a developer, I want the parser to be a pure, separate function, so that it is easy to test and reuse.

#### Acceptance Criteria

1. THE Parser SHALL accept transcript text and a ledger context (menu, customers, entries, current time) and SHALL return an Intent object.
2. THE Parser SHALL have no side effects and SHALL NOT access localStorage, the DOM, the clock, or the browser speech APIs.
3. WHEN the Parser is called twice with the same inputs, THE Parser SHALL return equal Intent objects.
4. THE Parser SHALL be located in a module separate from the user interface components.
5. IF the transcript matches no known intent, THEN THE Parser SHALL return an Intent of kind unknown.

### Requirement 7: Numbers and quantities (REQ-007)

**User Story:** As a shopkeeper, I want numbers understood as digits or words in Hindi, English or Marathi, so that I can say quantities naturally.

#### Acceptance Criteria

1. THE Parser SHALL interpret digits and number words from 1 to 10 in Devanagari, Roman Hinglish and English, including ek/एक/one, do/दो/two/don, teen/तीन/three, char/चार/four, paanch/पाँच/five and das/दस/ten.
2. THE Parser SHALL interpret Devanagari digits (०–९) as equal to the corresponding ASCII digits.
3. THE Parser SHALL interpret tens and hundreds number words for amounts and quantities in Devanagari, Roman Hinglish and English, including das/दस (10), bees/बीस (20), pachaas/पचास (50), sau/सौ (100), do sau/दो सौ (200) and paanch sau/पाँच सौ (500).
4. THE Parser SHALL interpret multi-digit ASCII and Devanagari digit strings (for example "200" and "२००") as the corresponding integer value.
5. WHEN the transcript is "Rohan ne do sau rupaye diye", THE Parser SHALL return a payment Intent for Rohan with amount 200.
6. WHEN an item has no quantity, THE Parser SHALL assume a quantity of 1 and SHALL flag the Intent as quantity-assumed.
7. WHEN the quantity-assumed flag is set, THE Voice_Udhaar_App SHALL state in the read-back that a quantity of 1 was assumed.
8. WHEN a payment amount is spoken, THE Parser SHALL interpret the amount from digits or number words, including the units "rupaye", "rupees", "रुपये" and "₹".

### Requirement 8: Mixed-script and mixed-language parsing (REQ-008)

**User Story:** As a shopkeeper, I want mixed Hindi and English sentences understood, so that I do not have to change how I speak.

#### Acceptance Criteria

1. THE Parser SHALL parse Devanagari input, Roman Hinglish input, and sentences that combine both scripts or languages in a single utterance.
2. THE Parser SHALL parse "तीन शिकंजी, एक सैंडविच", "teen shikanji, ek sandvich" and "Rohan ke naam pe 3 shikanji add karo" into the correct customer, items and quantities.
3. THE Parser SHALL extract multiple items from one utterance when they are joined by "aur", "और", "and", "," or a comparable connector.
4. THE Parser SHALL normalise case, punctuation and surrounding whitespace before matching.

### Requirement 9: Single language file and extensibility (REQ-009)

**User Story:** As a developer, I want all words in one place, so that adding a language is easy.

#### Acceptance Criteria

1. THE Language_File SHALL contain all number words, command words, connector words, item and name synonyms, and spoken and on-screen reply templates.
2. THE Parser and Dialogue_Machine SHALL read words and phrases only from the Language_File and SHALL NOT embed language-specific literals in their logic.
3. THE Language_File SHALL be organised so that adding a language requires adding data entries only and no changes to Parser logic.
4. THE Language_File SHALL include Marathi number words (including "don" for two) and Marathi command words as synonyms.

### Requirement 10: Command words and confirmation replies (REQ-010)

**User Story:** As a shopkeeper, I want to confirm or reject by saying simple words, so that I can answer without touching the phone.

#### Acceptance Criteria

1. WHEN the transcript is "haan", "हाँ", "sahi", "सही" or "yes" while the Dialogue_Machine is in confirming, THE Parser SHALL return an Intent of kind confirm_yes.
2. WHEN the transcript is "nahi", "नहीं", "galat", "गलत", "cancel" or "no" while the Dialogue_Machine is in confirming, THE Parser SHALL return an Intent of kind confirm_no.
3. THE Parser SHALL recognise "hata do" and "हटा दो" as the delete command, "kitna baaki" and "कितना बाकी" as the balance query, "diye" and "दिए" as the payment verb, and "naya customer" and "नया ग्राहक" as the new customer command.
4. WHEN a confirm_no Intent is processed, THE Voice_Udhaar_App SHALL discard the pending action, speak "Dobara bolein.", and return to idle.

### Requirement 11: Synonyms and fuzzy matching (REQ-011)

**User Story:** As a shopkeeper, I want spelling and accent variants matched, so that misrecognised words still work.

#### Acceptance Criteria

1. THE Parser SHALL match menu items by synonyms in both scripts, including shikanji, शिकंजी, shikanjvi, nimbu pani, नींबू पानी, sandwich, सैंडविच and sandvich.
2. THE Parser SHALL match customer names across scripts, including Rohan and रोहन.
3. WHEN a spoken name exactly matches a known customer name or a customer name synonym, THE Parser SHALL select that customer and SHALL NOT run fuzzy matching or disambiguation.
4. WHEN a spoken item exactly matches a menu item name or a menu item synonym, THE Parser SHALL select that menu item and SHALL NOT run fuzzy matching.
5. WHEN a spoken name has no exact match, THE Parser SHALL compute the Levenshtein distance against each known customer name and each name synonym, and SHALL accept the closest candidate whose distance is at most 1 for names of 5 or fewer characters, or at most 2 for longer names.
6. WHEN a spoken item has no exact match, THE Parser SHALL match the item name with the same Levenshtein-based fuzzy rule.

### Requirement 12: Add order with read-back and confirmation (REQ-012)

**User Story:** As a shopkeeper, I want to add an order by voice and confirm it, so that the ledger stays correct.

#### Acceptance Criteria

1. WHEN the Parser returns an add_order Intent, THE Voice_Udhaar_App SHALL show a Confirmation_Card with the customer, each item with quantity, the order amount, and the customer's new total Balance.
2. WHEN the Confirmation_Card is shown, THE Voice_Udhaar_App SHALL speak a read-back in the form "Rohan ke khate mein 3 shikanji aur 1 sandwich, 140 rupaye. Kul baaki 320 rupaye. Sahi hai?".
3. WHEN the user says yes or taps the "हाँ / Haan" button, THE Voice_Udhaar_App SHALL save the Entry as active, play a chime, and show a green tick.
4. WHEN the user says no or taps the "दोबारा बोलें / Dobara bolein" button, THE Voice_Udhaar_App SHALL discard the pending Entry.
5. THE Voice_Udhaar_App SHALL save an Entry or Payment only after spoken or tapped confirmation.
6. WHEN the order is "Rohan ke naam pe 3 shikanji aur 1 sandwich" with menu prices shikanji 30 and sandwich 50, THE Voice_Udhaar_App SHALL compute an order amount of 140.

### Requirement 13: Balance query (REQ-013)

**User Story:** As a shopkeeper, I want to ask a customer's balance, so that I can tell them what they owe.

#### Acceptance Criteria

1. WHEN the Parser returns a balance_query Intent for a known customer, THE Voice_Udhaar_App SHALL speak and display that customer's Balance.
2. WHEN a balance is displayed, THE Voice_Udhaar_App SHALL also display the customer's last 5 entries, including payments and deleted records.
3. WHEN a balance query is answered, THE Dialogue_Machine SHALL return to idle without requiring confirmation.

### Requirement 14: Payments (REQ-014)

**User Story:** As a shopkeeper, I want to record a payment, so that the customer's balance goes down.

#### Acceptance Criteria

1. WHEN the Parser returns a payment Intent, THE Voice_Udhaar_App SHALL show a Confirmation_Card with the customer, the amount paid, and the new Balance.
2. WHEN the Confirmation_Card for a payment is shown, THE Voice_Udhaar_App SHALL speak a read-back stating the customer, the amount and the new Balance, and ask for confirmation.
3. WHEN the user confirms a payment, THE Voice_Udhaar_App SHALL save the Payment as active and reduce the customer's Balance by the payment amount.
4. WHEN the transcript is "Rohan ne 200 rupaye diye", THE Parser SHALL return a payment Intent for Rohan with amount 200.

### Requirement 15: Undo last entry (REQ-015)

**User Story:** As a shopkeeper, I want to remove my last entry by voice, so that I can fix mistakes.

#### Acceptance Criteria

1. WHEN the Parser returns an undo_last Intent, THE Voice_Udhaar_App SHALL show a Confirmation_Card for the most recent active Entry or Payment and ask for confirmation.
2. WHEN the user confirms the undo, THE Voice_Udhaar_App SHALL mark that record as deleted and record the deletion timestamp.
3. THE Voice_Udhaar_App SHALL keep a deleted record visible in the list, labelled "हटाया / deleted" with its deletion timestamp.
4. IF no active record exists, THEN THE Voice_Udhaar_App SHALL tell the user that there is nothing to remove.

### Requirement 16: Duplicate order guard (REQ-016)

**User Story:** As a shopkeeper, I want a warning about repeated orders, so that I do not charge twice by accident.

#### Acceptance Criteria

1. WHEN an add_order Intent has the same customer and the same items and quantities as an active Entry created within the Duplicate_Window, THE Parser SHALL flag the Intent as a duplicate with the elapsed minutes.
2. WHEN a duplicate flag is set, THE Voice_Udhaar_App SHALL speak "Rohan ke naam pe yehi order 12 minute pehle likha tha. Dobara jodna hai?" with the customer name and elapsed minutes substituted.
3. WHEN the user confirms a duplicate warning, THE Voice_Udhaar_App SHALL continue to the order Confirmation_Card.
4. WHEN the user declines a duplicate warning, THE Voice_Udhaar_App SHALL discard the pending order and add nothing.
5. WHEN a matching Entry is older than 30 minutes, THE Parser SHALL NOT flag the Intent as a duplicate.
6. WHEN a matching Entry has status deleted, THE Parser SHALL NOT flag the Intent as a duplicate.

### Requirement 17: Setup by voice (REQ-017)

**User Story:** As a shopkeeper, I want to add customers and menu items by voice, so that I can set up without typing.

#### Acceptance Criteria

1. WHEN the transcript is "Naya customer, Amit", THE Parser SHALL return a new_customer Intent with the name "Amit".
2. WHEN the transcript is "Menu mein chai add karo, 15 rupaye", THE Parser SHALL return an add_menu_item Intent with the name "chai" and the price 15.
3. WHEN a new_customer or add_menu_item Intent is processed, THE Voice_Udhaar_App SHALL read back the value and save it only after confirmation.
4. IF the new customer name or menu item name already exists, THEN THE Voice_Udhaar_App SHALL tell the user it already exists and SHALL NOT create a duplicate.

### Requirement 18: Ambiguous and unknown customers (REQ-018)

**User Story:** As a shopkeeper, I want the app to ask when a name is unclear, so that the wrong customer is not charged.

#### Acceptance Criteria

1. WHEN the spoken name exactly matches one customer name or customer name synonym (for example "Rohan" with customers Rohan and Rohit), THE Parser SHALL select that customer and SHALL NOT return a disambiguation result.
2. IF the spoken name has no exact match and matches two or more customers within the fuzzy threshold (for example "Rohin" for Rohan and Rohit), THEN THE Parser SHALL return a disambiguation result listing the candidates.
3. WHEN a disambiguation result is returned, THE Dialogue_Machine SHALL enter the disambiguating state, speak "Rohan ya Rohit?", and show a large tap button for each candidate.
4. WHEN the user says or taps one candidate, THE Dialogue_Machine SHALL resume the original Intent with that customer.
5. IF the spoken name matches no customer exactly and no customer within the fuzzy threshold, THEN THE Voice_Udhaar_App SHALL speak "Naya customer banayein?" and show "हाँ / Haan" and "दोबारा बोलें / Dobara bolein" buttons.
6. WHEN the user confirms creating a new customer, THE Voice_Udhaar_App SHALL add the customer and continue the original Intent.

### Requirement 19: Unknown item and missing information (REQ-019)

**User Story:** As a shopkeeper, I want clear feedback when an item is unknown, so that I can say it correctly.

#### Acceptance Criteria

1. IF an item in the transcript matches no menu item or synonym, THEN THE Parser SHALL return an unknown-item result containing the unmatched text.
2. WHEN an unknown-item result is returned, THE Voice_Udhaar_App SHALL speak "Ye item menu mein nahi hai" and read out the names of the menu items.
3. IF an order or payment transcript contains no customer name, THEN THE Voice_Udhaar_App SHALL ask the user for the customer name.
4. IF a payment transcript contains no amount, THEN THE Voice_Udhaar_App SHALL ask the user for the amount.

### Requirement 20: Silence and low-confidence handling (REQ-020)

**User Story:** As a shopkeeper in a noisy place, I want the app to double-check what it heard, so that bad recognition does not corrupt the ledger.

#### Acceptance Criteria

1. IF the Speech_Recognizer returns no speech for 5 seconds after listening starts, THEN THE Voice_Udhaar_App SHALL speak "Kuch sunai nahi diya, dobara bolein" and keep the mic ready.
2. IF the final transcript confidence is below the Confidence_Threshold, THEN THE Voice_Udhaar_App SHALL display the heard text, speak "Maine suna: [text]. Sahi hai?", and show large "हाँ / Haan" and "दोबारा बोलें / Dobara bolein" buttons.
3. WHEN the user confirms a low-confidence transcript, THE Voice_Udhaar_App SHALL pass the heard text to the Parser flow.
4. WHEN the user rejects a low-confidence transcript, THE Voice_Udhaar_App SHALL discard the text and return to idle.
5. IF the Speech_Recognizer reports a confidence value of 0 or undefined, THEN THE Voice_Udhaar_App SHALL treat that value as "no confidence value" and SHALL treat the transcript as meeting the Confidence_Threshold.
6. WHILE a spoken reply is playing, THE Voice_Udhaar_App SHALL ignore microphone input so that the app does not hear its own voice.

### Requirement 21: Dialogue state machine (REQ-021)

**User Story:** As a developer, I want a small state machine, so that the conversation flow is predictable and testable.

#### Acceptance Criteria

1. THE Dialogue_Machine SHALL have exactly the states idle, listening, confirming and disambiguating.
2. WHEN the user starts the mic or submits typed text in the idle state, THE Dialogue_Machine SHALL transition as defined for listening or Intent handling.
3. WHEN an Intent needs confirmation, THE Dialogue_Machine SHALL enter the confirming state with the pending action stored.
4. WHEN a pending action is saved or discarded, THE Dialogue_Machine SHALL return to idle and clear the pending action.
5. WHILE the Dialogue_Machine is in the confirming or disambiguating state, THE Dialogue_Machine SHALL accept only a yes, no, candidate choice or cancel input and SHALL treat any other input as a request to repeat the question.
6. THE Dialogue_Machine SHALL be implemented as a pure transition function so that it can be unit-tested without a browser.

### Requirement 22: Spoken replies (REQ-022)

**User Story:** As a shopkeeper, I want replies spoken in Hindi, so that I can keep my eyes on the customer.

#### Acceptance Criteria

1. THE Speech_Speaker SHALL speak replies in Hindi or Hinglish by default.
2. WHERE the device has a Hindi voice (lang hi-IN), THE Voice_Udhaar_App SHALL select that voice for speech.
3. IF the device has no Hindi voice, THEN THE Voice_Udhaar_App SHALL display the reply as text and show a message that no Hindi voice is available.
4. THE Voice_Udhaar_App SHALL display every spoken reply on screen as text.

### Requirement 23: Graceful degradation (REQ-023)

**User Story:** As a demo presenter, I want the app to work without a microphone or Chrome, so that I can demo anywhere.

#### Acceptance Criteria

1. IF the browser does not support the Speech_Recognizer, THEN THE Voice_Udhaar_App SHALL display a clear message and switch to Fallback_Mode.
2. IF microphone permission is denied or blocked, THEN THE Voice_Udhaar_App SHALL display a clear message and switch to Fallback_Mode.
3. IF the page is served from an insecure non-localhost origin, THEN THE Voice_Udhaar_App SHALL display a message that the microphone requires HTTPS or localhost.
4. WHILE the Voice_Udhaar_App is in Fallback_Mode, THE Voice_Udhaar_App SHALL show replies as text and show large "हाँ / Haan", "नहीं / Nahi" and candidate tap buttons for each confirmation.
5. WHILE the Voice_Udhaar_App is in Fallback_Mode, THE Voice_Udhaar_App SHALL support the complete flow of order, payment, balance query, undo, duplicate guard and setup through the Typed_Input_Box and tap buttons.
6. THE Voice_Udhaar_App SHALL show tap confirmation buttons whenever a confirmation is pending, whether or not voice is available.

### Requirement 24: Today's entries list (REQ-024)

**User Story:** As a shopkeeper, I want to see today's activity, so that I can check what was recorded.

#### Acceptance Criteria

1. THE Voice_Udhaar_App SHALL list today's Entries and Payments with customer, items, amount, time and status.
2. THE Voice_Udhaar_App SHALL display the customer's running Balance beside each listed customer.
3. WHEN a new record is saved, THE Voice_Udhaar_App SHALL update the list without a page reload.

### Requirement 25: Unit test coverage (REQ-025)

**User Story:** As a developer, I want unit tests for the parser and flow, so that regressions are caught.

#### Acceptance Criteria

1. THE project SHALL include unit tests for the Parser covering number words, mixed language, duplicate detection, similar names, unknown item, missing quantity, payment and undo.
2. THE project SHALL include Parser tests with Devanagari, Roman Hinglish and mixed-script inputs.
3. THE project SHALL include unit tests for the Dialogue_Machine transitions, Balance calculation and Levenshtein matching.
4. THE project SHALL provide a command `npm test` that runs all unit tests once without watch mode.
5. THE project SHALL tag each test with its REQ identifier.

### Requirement 26: Build, run and packaging (REQ-026)

**User Story:** As a hackathon judge, I want one command to run the app, so that I can evaluate it quickly.

#### Acceptance Criteria

1. THE repository SHALL be a public GitHub repository using React, Vite and TypeScript with no backend.
2. WHEN the command `npm install && npm run dev` is run, THE Voice_Udhaar_App SHALL serve on localhost.
3. THE repository SHALL contain a `docker-compose.yml` at the repo root that uses `build: .` and maps port 3000 to the container port (3000:80).
4. WHEN the command `docker compose up --build` is run, THE repository SHALL build and start the app with that single command.
5. THE repository SHALL contain a multi-stage Dockerfile that builds the production bundle with Node and serves it with nginx.
6. WHEN `http://localhost:3000` is opened after `docker compose up --build`, THE Voice_Udhaar_App SHALL show the Voice Udhaar main screen and not a default nginx or Vite page.
7. THE repository SHALL contain a `.gitignore` that excludes `node_modules` and `dist`.
8. THE repository SHALL contain at least 300 lines of original application code and SHALL NOT be an unmodified starter template.

### Requirement 27: Documentation (REQ-027)

**User Story:** As a judge or new developer, I want a clear README, so that I can run and demo the app.

#### Acceptance Criteria

1. THE README SHALL describe what Voice Udhaar is.
2. THE README SHALL document how to run the app with Docker (`docker compose up --build`, port 3000) and with npm (`npm install && npm run dev`).
3. THE README SHALL document browser support, stating Chrome on Android as the target and noting that the microphone requires HTTPS or localhost.
4. THE README SHALL include a 60-second demo script covering order, balance, payment, undo, duplicate guard and setup by voice.
5. THE README SHALL explain how to add a new language through the Language_File.

## Traceability Index

| REQ | Topic |
|-----|-------|
| REQ-001 | Startup and keyless operation |
| REQ-002 | Persistence and preload |
| REQ-003 | Balance calculation |
| REQ-004 | Screen and visual design |
| REQ-005 | Speech input and language priority |
| REQ-006 | Parser purity |
| REQ-007 | Numbers, tens, hundreds and quantities |
| REQ-008 | Mixed-script parsing |
| REQ-009 | Single language file |
| REQ-010 | Command words |
| REQ-011 | Exact-match priority, synonyms and fuzzy matching |
| REQ-012 | Add order flow |
| REQ-013 | Balance query |
| REQ-014 | Payments |
| REQ-015 | Undo |
| REQ-016 | Duplicate guard |
| REQ-017 | Setup by voice |
| REQ-018 | Exact-match priority, ambiguous and unknown customers |
| REQ-019 | Unknown item and missing info |
| REQ-020 | Silence, low confidence, and 0/undefined confidence treated as absent |
| REQ-021 | Dialogue state machine |
| REQ-022 | Spoken replies |
| REQ-023 | Graceful degradation |
| REQ-024 | Today's entries list |
| REQ-025 | Unit tests |
| REQ-026 | Build, run, packaging |
| REQ-027 | Documentation |
