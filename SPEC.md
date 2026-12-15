# Mochi: local features spec

Source: Mochi 26.12.2 for Linux (`app.asar` SHA-256 `91c7d307…4e19a1a`), read statically with REA and by hand.
Card syntax and the `.mochi` format were also checked against Mochi's public docs. Nothing here was confirmed by using the app. Items marked **(unverified)** are inferred from names or interface text.

Out of scope: accounts, sync, payments, publishing decks, API keys, anything that calls Mochi's servers.

## 1. How Mochi is built

| Part | What it uses |
|---|---|
| Shell | Electron, with one window |
| Interface | ClojureScript, React, re-frame |
| Editor | Slate |
| Storage | PouchDB on SQLite, one file: `mochi.db` |
| Document format | Transit-encoded JSON |
| Markdown | A fork of Remarkable, plus KaTeX, highlight.js and diagrams |

The clone does not need this stack. Only the data model and the rules below matter.

## 2. Data model

### Card
| Field | Meaning |
|---|---|
| `id` | 8-character random ID |
| `deck-id`, `template-id` | Parent deck; optional template |
| `name` | Derived from the content, "Untitled card" if empty |
| `content` | Markdown; sides separated by a `---` line |
| `fields` | Values per template field: `{id, value}` |
| `pos` | Sort key as a string, so a card can be inserted between two others |
| `tags`, `references` | Sets |
| `attachments` | Files by name |
| `reviews`, `reverse-reviews` | Review lists |
| `cloze/indexes`, `cloze/reviews` | Cloze groups, and one review list per group |
| `needs-rereview?` | "Missed" flag, with separate reverse and cloze versions |
| `archived?`, `trashed?`, `pinned?`, `review-reverse?` | State |
| `created-at`, `updated-at` | Dates |

### Review
`date`, `due`, `interval` (days), `remembered?`, `duration`, `rereview?`

### Deck
`id`, `name`, `parent-id` (nesting), `sort`, `template-id`, `cards-view`, `archived?`, `trashed?`, show-sides setting, review settings, saved views with filters.

### Template
`id`, `name`, `content`, `pos`, `style` (text alignment), `fields`: `{id, name, type, pos, options}`.
The primary field always has the ID `name`.

## 3. Card syntax

| Syntax | Meaning |
|---|---|
| `---` on its own line | Next side of the card |
| `{{text}}` | Hidden text (cloze) |
| `{{1::text}}` | Numbered cloze; each number is reviewed separately, with only that group hidden |
| `<< Field >>` | Template field |
| `<<#Field>> … <</Field>>` | Shown only when the field is filled |
| `<<^Field>> … <</Field>>` | Shown only when the field is empty |
| `[[Title\|id]]` or `[[id]]` | Link to a card or deck |
| `![[id]]` | Embedded card |
| `![](@media/file.png)` | Attachment |
| `#tag` | Tag |

Also present: LaTeX, highlighted code, tables, ruby/furigana, highlight, sub/superscript, definition lists.

## 4. Template field types

| Works offline | Needs a server |
|---|---|
| Text, Checkbox, Number, Draw | AI text, Text to speech, Image search, Translation, Transcription, Dictionary, Dictionary part, Pinyin |

Furigana is not marked Pro, but the app has a furigana API call. Whether it works offline is **unverified**.

## 5. Scheduling

Two answers only: **Forgot** and **Remembered**.

### Defaults
| Setting | Default |
|---|---|
| Algorithm | Mochi |
| Remember multiplier | 2 |
| Forgot multiplier | 0.5 |
| Target retention (FSRS) | 0.9 |
| Randomness, reverse review, retire cards | Off |
| Max interval, new cards per day | No limit |

Review settings can be set globally or per deck. Subdecks inherit from their parent.

### Learning a new card
Adds a first review dated today and due today, so the card enters the review queue right away.

### Mochi algorithm: Remembered
1. If the card is not due yet, record nothing.
2. `base` = the larger of the last interval and the days since the last review.
3. `interval` = `base × (multiplier + noise)`, at least 1. If `base` is 0, the interval is 1.
4. Cap at the max interval, if set.
5. Due date = today + the rounded interval.

On-time reviews with defaults give: 1, 2, 4, 8, 16… days.

### Mochi algorithm: Forgot
1. `interval` = `last interval × (forgot multiplier + noise)`, at least 1.
2. If the card is already flagged as missed, use the days since the last review instead of the last interval.
3. Flag the card as missed.

### Missed cards
- Missed cards go into a second queue for the same session.
- Remembering one there clears the flag and leaves the schedule unchanged.
- Forgetting one there adds one more review. Further misses on the same day only keep the flag.

### Noise
When randomness is on, a random value between -0.1 and +0.1 is added to the multiplier.

### FSRS
- Uses the `ts-fsrs` library with 21 weights (FSRS-6) and short-term steps off.
- Forgot maps to *Again*, Remembered to *Good*. *Hard* and *Easy* are never used.
- The card state is rebuilt by replaying its review history.
- Randomness turns on the library's own fuzz.

### Reverse review
Applies only when the deck or card enables it and the card (or its template) has at least two sides. It has its own review list.

### Retired cards
A card is at its maximum when the last review was remembered and the review before it already had an interval at or above the max. The "retire cards" setting removes those from the schedule.

### Retention rate
Remembered reviews ÷ all reviews. The first (learning) review is skipped, and so are any misses before the first remembered review.

## 6. Review queues

| Queue | Contents |
|---|---|
| New | Never reviewed; limited per deck per day |
| Due | Due today |
| Overdue | Due before today |
| Missed | Flagged as missed |

- The Inbox combines all four, with a filter.
- Deck queues include subdecks. Archived and trashed decks are skipped.
- Quick review (cram) uses any filtered cards and does not change the schedule.

## 7. Screens

- **Sidebar:** Inbox, Dashboard, deck tree, tags, templates, trash, pinned cards, search
- **Deck page:** list, grid, column, table and notebook views; sorting, filters, saved views, multi-select actions
- **Card editor:** Markdown editor with a formatting popover, `[[` link menu, side and cloze buttons
- **Review:** flip sides, reveal cloze, Forgot/Remembered, optional typed cloze, progress, undo
- **Dashboard:** heatmap, retention, review forecast, cards learned, review time, deck progress
- **Templates:** field editor and preview
- **Diagram editor:** hide and reveal boxes over an image
- **Settings:** appearance, dark mode, custom CSS, LaTeX macros, scheduling with a simulator, shortcuts

**Sort by:** manual, created, updated, due date, last review, interval, retention, references, alphabetical, random, template field.

**Filter by:** tags, content, template, dates, counts, retention, and state (new, pinned, archived, retired, reverse).

## 8. Import and export

| Format | Import | Export |
|---|---|---|
| `.mochi` | Yes | Yes |
| Markdown | Yes | Yes |
| CSV | Yes | Yes |
| Anki `.apkg` | Yes (older Anki export format only) | No |

A `.mochi` file is a ZIP with `data.json` (Transit JSON) or `data.edn`, plus the attachment files.
The top level is `version: 2`, `decks`, `templates` and `cards`. Cards can also be nested inside each deck.

## 9. Not checked

- Exact layout, spacing and animations
- Full keyboard shortcut list
- CSV column rules and Markdown import options
- Full-text search ranking
- Drawing and diagram file formats

## 10. Building the clone

- Write new code, and do not reuse Mochi's code, icons, sample decks or name. The app says "Copyright Mochi Cards, LLC". Its `package.json` lists ISC, which is also npm's default value, so do not rely on it.
- Move data through a `.mochi` export, not by opening Mochi's live `mochi.db`.
