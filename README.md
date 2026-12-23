# Spaced Recall

Spaced repetition for [Obsidian](https://obsidian.md), scheduled with [FSRS](https://github.com/open-spaced-repetition/ts-fsrs).

> **Status: early development.** You can write and review cards, but there are no decks or statistics yet. Follow the roadmap below.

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
- Tags under `#review/` name decks, so `#review/dbms` puts a note's cards in the `dbms` deck.
- Cards in code blocks, math blocks and `%%` comments are ignored.
- Callout types and tags can be changed in **Settings → Spaced Recall**.

Each card gets a block ID such as `^k3x9ab` so its history survives edits and moves. IDs are added to a note you edit once you leave it, or on demand with **Add card IDs to current note** or **Add card IDs to all notes**. A whole-note card keeps its ID in the `sr-id` property.

## Reviewing

Select the brain icon in the ribbon, or run **Review cards**. Due cards come first, then new ones. The two directions of a reversed card are separate reviews.

| Key | Action |
| --- | --- |
| `Space` or `Enter` | Show the answer, then grade it Good |
| `1` to `4` | Again, Hard, Good, Easy (`1` and `2` are Again and Good with two answer buttons) |
| `C` | Show or hide where the card comes from: its note, headings and the text around it |
| `E` | Open the note with the cursor on the card |

A card with no answer yet still comes up. Press `E` to write the answer in the note, then go back to the review tab and grade yourself.

## Scheduling

Due dates come from [FSRS](https://github.com/open-spaced-repetition/ts-fsrs), set up under **Settings → Spaced Recall → Scheduling**:

- **Target retention**: the chance that you still remember a card when it comes due. 90% by default.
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
