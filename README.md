# Spaced Recall

Spaced repetition for [Obsidian](https://obsidian.md), scheduled with [FSRS](https://github.com/open-spaced-repetition/ts-fsrs).

> **Status: early development.** You can write cards, sort them into decks and review them, but there are no statistics yet. Follow the roadmap below.

## Features (planned)

- Flashcards written inline in your notes (`;;` basic, `;;;` reversed), as callouts (`[!question]` / `[!answer]`), or whole notes as cards.
- FSRS scheduling with personal weights.
- Review state stored in sync-safe, per-device log files, keyed by block IDs, so your notes stay clean.
- Decks built from tags and folders, which you can turn on and off.
- A keyboard-driven review pane that can jump straight to the card's block in its note.
- Statistics, leech detection, and migration from the existing Spaced Repetition plugin.

## Writing cards

```markdown
What is a primary key?;;A column that uniquely identifies a row
Paris;;;Capital of France        <- reversed: asked both ways
Explain 3NF;;                    <- no answer yet: answer it at first review

> [!question] What does ACID stand for?

> [!answer]-
> Atomicity, consistency, isolation, durability.
```

- A note tagged `#card` is one card: its title is the question and its body the answer.
- Cards in code blocks, math blocks and `%%` comments are ignored.
- Callout types and tags can be changed in **Settings → Spaced Recall**.

Each card gets a block ID such as `^k3x9ab` so its history survives edits and moves. IDs are added to a note you edit once you leave it, or on demand with **Add card IDs to current note** or **Add card IDs to all notes**. A whole-note card keeps its ID in the `sr-id` property.

An ID belongs at the very end of its line. If you type a tag after it, the card keeps its history, and the ID moves to the end again the next time IDs are written.

## Decks

A deck is a name that cards get from their tags:

```markdown
#review/dbms                     <- all flashcards in this note

What is a tuple?;;A row of a relation
What is a natural join?;;A join on all columns with the same name #review/dbms/joins
```

- `#review/dbms` is for flashcards and `#card/dbms` for whole notes. Both mean the same `dbms` deck. If a note has only one of the two, it counts for all the cards in the note.
- A tag on a card is about that card. A tag anywhere else in the note, or in its properties, is about all the cards in it.
- `dbms/joins` is a sub-deck of `dbms`, so reviewing `dbms` includes it.
- A card can be in several decks. Cards in none are listed under **No deck**.
- To use the folders of your vault as decks, change **Make decks from** in the settings.

Decks have no files of their own, and a card's history belongs to its ID. You can change tags and move notes at any time without losing it.

### Deck settings

**Settings → Spaced Recall → Decks** lists your decks. Turn one off to pause its cards and its sub-decks. Paused cards keep their history, and a card in several decks still comes up while one of them is on.

The gear beside a deck opens the rest of its settings, which also apply to its sub-decks:

- **Include #sec cards**: explained below.
- **Target retention**: used instead of the general one. A sub-deck can set its own, and a card in several decks uses the highest.
- **New cards per day** and **Reviews per day**: no limit unless you set one. A reversed card counts as two. Cards you are still learning are never held back.
- **Shuffle new cards**: bring them up in a random order instead of the order of your notes.

### Cards you need only for a while

Some cards matter only until an exam, such as exact definitions. Tag them `#sec`, or tag a note to mark all of its cards:

```markdown
Define BCNF;;Every determinant is a candidate key #sec
```

After the exam, turn off **Include #sec cards** for the deck. Its other cards go on as before, and the `#sec` cards keep their history in case you need them again. The tag is not shown when you review the card.

## Reviewing

Select the brain icon in the ribbon, or run **Review cards**. Due cards come first, then new ones. The two directions of a reversed card are separate reviews.

Two buttons at the top choose what to review. The first picks a deck, or all of them. The second picks which of its cards: all, only `#sec` cards, those in notes edited today, or those you failed in the last 7 days.

When no more cards are due in the deck or the kind of cards you picked, the pane offers the ones that are not due yet, for example for the night before an exam. It offers cards over the daily limits in the same way.

| Key | Action |
| --- | --- |
| `Space` or `Enter` | Show the answer, then grade it Good |
| `1` to `4` | Again, Hard, Good, Easy (`1` and `2` are Again and Good with two answer buttons) |
| `C` | Show or hide where the card comes from: its note, headings and the text around it |
| `E` | Open the note with the cursor on the card |
| `D` | Choose a deck |
| `F` | Choose which of its cards to review |

A card with no answer yet still comes up. Press `E` to write the answer in the note, then go back to the review tab and grade yourself.

## Scheduling

Due dates come from [FSRS](https://github.com/open-spaced-repetition/ts-fsrs), set up under **Settings → Spaced Recall → Scheduling**:

- **Target retention**: the chance that you still remember a card when it comes due. 90% by default, and a deck can have its own.
- **Answer buttons**: Again, Hard, Good and Easy, or just Again and Good.
- **Vary due dates** and **Even out daily reviews**: intervals of about three days or more can move a little, towards the day with the fewest cards due.
- **Weights**: the FSRS-7 defaults, or paste your own. 34 weights use FSRS-7. 21, 19 or 17 weights, from FSRS-6, 5 or 4.5, use FSRS-6.

A card's schedule is never saved. It is worked out from the review history, so changing the target retention or weights moves the due dates of cards you have already reviewed.

### Where review history lives

History is kept in the plugin folder, never in your notes:

- `reviews/<device-id>.jsonl`: one file per device. A device only ever appends to its own file, so Git, iCloud and Obsidian Sync never see two devices change the same file. Card state is the replay of all devices' files, merged by time.
- `cache/<device-id>.json`: a per-device snapshot for a fast start. It is safe to delete and is rebuilt from the logs.

## Roadmap

| Phase | Scope |
| --- | --- |
| 0 | Foundation: tooling, lint, tests, release workflow |
| 1 | Card parsing and storage |
| 2 | FSRS scheduling |
| 3 | Review pane |
| 4 | Decks |
| 5 | Dashboard, statistics, leeches, migration |
| 6 | Documentation, beta via BRAT, community plugin submission |

## Installation

Not yet in the community plugin list. Once beta releases exist you can install with [BRAT](https://github.com/TfTHacker/obsidian42-brat).

Manual install: copy `main.js`, `manifest.json` and `styles.css` from a [release](https://github.com/syednumanchawoo/obsidian-spaced-recall/releases) into `<vault>/.obsidian/plugins/spaced-recall/`, then enable the plugin under **Settings → Community plugins**.

## Development

Requires Node.js 22 or later.

```bash
npm install
npm run dev      # rebuild main.js on change
npm run lint     # ESLint with Obsidian community rules (warnings fail)
npm test         # Vitest unit tests
npm run build    # type-check and production bundle
npm run check    # all of the above
```

To test in a vault, clone this repository into `<vault>/.obsidian/plugins/spaced-recall/`, run `npm run dev`, and reload Obsidian.

### Releasing

1. `npm version patch` (or `minor`/`major`). This updates `package.json`, `manifest.json` and `versions.json` and creates a tag with no `v` prefix.
2. `git push --follow-tags`.
3. The Release workflow builds the plugin and creates a draft GitHub release with `main.js`, `manifest.json` and `styles.css`. Review it and publish.

## License

[MIT](LICENSE)
