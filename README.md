# Spaced Recall

Spaced repetition for [Obsidian](https://obsidian.md), scheduled with [FSRS](https://github.com/open-spaced-repetition/ts-fsrs).

> **Status: early development.** You can write cards, sort them into decks, review them and see how you are doing, but there is no release yet. Follow the roadmap below.

## Features

- Flashcards written inline in your notes (`;;` basic, `;;;` reversed), as callouts (`[!question]` / `[!answer]`), as headings with the text below them, or whole notes as cards.
- FSRS scheduling, with your own weights if you have them.
- Review history stored in sync-safe, per-device log files, keyed by block IDs, so your notes stay clean.
- Decks built from tags and folders, which you can turn on and off.
- A keyboard-driven review pane that can jump straight to the card's block in its note, and undo a wrong grade.
- A dashboard with what is due, how your reviews are going, and the cards you keep forgetting.
- Practice for an exam or a viva: pick the notes, set a time limit if you like, and repeat what you missed. It never changes your review history.

## Writing cards

```markdown
What is a primary key?;;A column that uniquely identifies a row
Paris;;;Capital of France        <- reversed: asked both ways
Explain 3NF;;                    <- no answer yet: answer it at first review

> [!question] What does ACID stand for?

> [!answer]-
> Atomicity, consistency, isolation, durability.

### Operator precedence in C #card/c

`*` and `/` come before `+` and `-`.
```

- A heading tagged `#card` is a card with the text below it. More about that [below](#headings-as-cards).
- A note with the tag `#card` anywhere else, such as in its properties, is one card: its title is the question and its body the answer.
- Cards in code blocks, math blocks and `%%` comments are ignored.
- Callout types and tags can be changed in **Settings → Spaced Recall**.

Each card gets a block ID such as `^k3x9ab` so its history survives edits and moves. IDs are added to a note you edit once you leave it, or on demand with **Add card IDs to current note** or **Add card IDs to all notes**. A whole-note card keeps its ID in the `sr-id` property. A heading has it on a line of its own below, such as `^card-k3x9ab`, because an ID in the heading would break links to it.

An ID belongs at the very end of its line. If you type a tag after it, the card keeps its history, and the ID moves to the end again the next time IDs are written. The same goes for text that you type between a heading and its ID: the ID moves back up.

### Headings as cards

Put `#card` at the end of a heading, or `#card/c` to add the card to the deck `c`:

```markdown
### Operator precedence in C #card/c

`*` and `/` come before `+` and `-`.

#### Operators on the same level

Most go from left to right.

### Arrays in C                    <- no tag, so not a card
```

- The answer is everything up to the next heading of the same level or above. The `####` part above belongs to the card.
- The tag is only about this heading, and never makes a card of the whole note.
- Other tags for the card, such as `#sec`, go on the heading as well. In the text below it, they are about all the cards in the note.
- Flashcards in the text below the heading are still cards of their own.
- Headings in quotes, callouts and lists cannot be cards.
- The tag becomes part of the heading's name, so links to that heading no longer find it. If you have such links, add the tag with the command **Rename this heading...**, and Obsidian updates them.

## Decks

A deck is a name that cards get from their tags:

```markdown
#review/dbms                     <- all flashcards in this note

What is a tuple?;;A row of a relation
What is a natural join?;;A join on all columns with the same name #review/dbms/joins
```

- `#review/dbms` is for flashcards and `#card/dbms` for whole notes. Both mean the same `dbms` deck. If a note has only one of the two, it counts for all the cards in the note. A heading card goes by both.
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
| `U` or `Ctrl+Z` (`Cmd+Z` on a Mac) | Take back the last grade |
| `D` | Choose a deck |
| `F` | Choose which of its cards to review |

A card with no answer yet still comes up. Press `E` to write the answer in the note, then go back to the review tab and grade yourself.

Taking back a grade shows the card again, so that you can pick the right one. Repeat it to go further back, up to where you opened the review tab or chose the deck.

## Practice

Practice is for going through your notes before an exam or a viva. It asks each card once, in random order, and leaves your review history, due dates and statistics as they are.

Run **Practice cards**, or select **Practice** in the dashboard or at the end of a review. Then choose what to practice:

- **Deck** and **Cards** work as in a review. A deck gives all its cards, also `#sec` cards that its reviews leave out. **All decks** leaves out the decks that are off.
- **Time limit** gives you a number of seconds for each question. Say your answer out loud. When the time is up, the right one appears. The time waits while you are in another tab.
- **Notes** lists the notes that the cards are in. Clear the box of each note that you do not want.

| Key | Action |
| --- | --- |
| `Space` or `Enter` | Show the answer, then mark it **Got it** |
| `1` or `2` | Missed it or Got it |
| `C` or `E` | Show the context or open the note, as in a review |
| `U` or `Ctrl+Z` (`Cmd+Z` on a Mac) | Take back the last answer |

At the end you see how many cards you knew, and can repeat the ones you missed. None of this is saved. Suspended cards and cards with no answer yet are left out.

## Dashboard

Select the gauge icon in the ribbon, or run **Open dashboard**. It shows:

- What there is to review now, overall and in each deck, and how much comes due in the next 7 days. Select a deck to review it.
- **Your reviews**: how many you did, how long they took and how many new cards you started. **Remembered** is the share of cards from an earlier day that you still knew. It should be close to your target retention.
- **Your cards**: how many are new, being learned, in review or learned. Learned cards come back after three weeks or more.
- The cards you keep forgetting, and those you have suspended.

### Cards you keep forgetting

Some cards take many reviews and still do not stick, often because of how they are written. Once you have forgotten a card 8 times, it is marked **Often forgotten** when it comes up, and the dashboard lists it. Try to rewrite it or split it up. The mark goes away once the card comes back after three weeks or more.

You can change the number, or turn this off, with **Settings → Spaced Recall → Scheduling → Often forgotten cards**.

### Suspending a card

A suspended card no longer comes up, but keeps its history. Choose **Suspend this card** in the menu of the review tab. For a card you keep forgetting, there is also a button in the dashboard. The dashboard lists all suspended cards, so that you can bring them back.

## Scheduling

Due dates come from [FSRS](https://github.com/open-spaced-repetition/ts-fsrs), set up under **Settings → Spaced Recall → Scheduling**:

- **Target retention**: the chance that you still remember a card when it comes due. 90% by default, and a deck can have its own.
- **Answer buttons**: Again, Hard, Good and Easy, or just Again and Good.
- **Vary due dates** and **Even out daily reviews**: intervals of about three days or more can move a little, towards the day with the fewest cards due.

The default FSRS-7 weights suit most people. If Anki or another optimizer has worked out your own, paste them under **Settings → Spaced Recall → Advanced**. 34 weights use FSRS-7. 21, 19 or 17 weights, from FSRS-6, 5 or 4.5, use FSRS-6.

A card's schedule is never saved. It is worked out from the review history, so changing the target retention or weights moves the due dates of cards you have already reviewed.

### Where review history lives

Your reviews are kept in a normal folder of your vault, `Spaced Recall history`, and never in your notes. They stay if you remove the plugin.

- The folder has one file per device, `spaced-recall-<device-id>.jsonl`. A device only ever adds to its own file, so Git, iCloud and Obsidian Sync never see two devices change the same one. What you see in the plugin is worked out from the files of all devices, merged by time.
- You can rename the folder or move it to any other place in the vault, but keep the names of the files, since the plugin finds them by name.
- The folder looks empty in Obsidian, which does not list this kind of file.
- With Obsidian Sync, turn on **Sync all other types** on each device.
- With Git, commit the folder along with your notes. You can ignore `.obsidian/plugins/spaced-recall/cache/`, which only makes the plugin start faster and is rebuilt when needed.

## What changes in your vault

If you keep your vault in Git, this is all that you will see from the plugin:

| Change | When |
| --- | --- |
| An ID at the end of a flashcard, or on its own line below a callout or heading card | When you leave a note that you have edited, or when you add IDs with a command or button |
| The `sr-id` property of a whole-note card | The same |
| Room for the answer | When you press `E` on a card that has none |
| A line in `Spaced Recall history/` | When you review or suspend a card, or take a grade back |
| `.obsidian/plugins/spaced-recall/data.json` | When you change a setting, the time limit in practice included |
| `.obsidian/plugins/spaced-recall/cache/` | Often. Leave it out of Git |

- Turning the plugin on, opening notes and reviewing do not change your notes.
- An ID stays the same once it is there. A copy of a card gets a new one.
- When a note gets its first `sr-id`, Obsidian writes all its properties in its own style. For example, `tags: [a, b]` becomes a list with one tag on each line, and comments are lost.
- To add IDs only with the commands, turn off **Add card IDs automatically** in the settings.

## Roadmap

| Phase | Scope |
| --- | --- |
| 0 | Foundation: tooling, lint, tests, release workflow |
| 1 | Card parsing and storage |
| 2 | FSRS scheduling |
| 3 | Review pane |
| 4 | Decks |
| 5 | Dashboard, statistics, undo, often forgotten cards |
| 6 | Headings as cards, practice with a time limit |
| 7 | Documentation, beta via BRAT, community plugin submission |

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
