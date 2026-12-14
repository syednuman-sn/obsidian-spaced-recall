# Spaced Recall

Spaced repetition for [Obsidian](https://obsidian.md), scheduled with [FSRS](https://github.com/open-spaced-repetition/ts-fsrs).

> **Status: early development.** This plugin does nothing useful yet. Follow the roadmap below.

## Features (planned)

- Flashcards written inline in your notes (`;;` basic, `;;;` reversed), as callouts (`[!question]` / `[!answer]`), or whole notes as cards.
- FSRS scheduling with personal weights.
- Review state stored in sync-safe, per-device log files, keyed by block IDs, so your notes stay clean.
- Decks built from tags and folders, which you can turn on and off.
- A keyboard-driven review pane that can jump straight to the card's block in its note.
- Statistics, leech detection, and migration from the existing Spaced Repetition plugin.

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
