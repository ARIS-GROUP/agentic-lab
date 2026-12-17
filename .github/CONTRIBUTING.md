# Contributing to AgenticLab

Thanks for your interest. This page covers how to get a working checkout, what a good change looks like, and how it gets merged.

## Getting set up

Follow [docs/getting-started.md](../docs/getting-started.md). In short:

```sh
pnpm install
pnpm tauri dev
```

The voice assistant is optional: the campus, console and activity views work without it.

## Using AI tools

You may use AI coding agents and assistants, under a strict process: say so in the pull request, read and
understand every line, keep the change small, run the checks and the app, never share secrets with the tool.
Read the full rules in [AI_POLICY.md](AI_POLICY.md); agents should also be pointed at [AGENTS.md](../AGENTS.md).
Pull requests that do not follow the policy are closed without review.

## Before you open a pull request

Run the same checks as CI:

```sh
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml   # when Rust code changed
```

`pnpm format` fixes formatting for you.

## Translations

AgenticLab is in English, French and Spanish; English is the default. The French text is the source: in the
code, every visible text is written in French and wrapped in `t("…")` (see `src/i18n/index.ts`). Each language
has a folder in `src/i18n/locales/<lang>/` with JSON files mapping the French text to its translation:

```json
{ "Réglages": "Settings", "{n} agents ouverts": "{n} open agents" }
```

- **Fix a translation:** edit the line in the JSON file and open a pull request.
- **Add a language:** copy `src/i18n/locales/en/` to a folder named after the language code (for example
  `de/`), translate the values (never the keys), add the language to `LANGS` in `src/i18n/index.ts`, and open a
  pull request. Keep the `{placeholders}` as they are.
- A text missing from a file shows in French: run the app in your language and look for French to find them.

## Versions

The version lives in the `VERSION` file at the root (kept equal in `package.json`, `src-tauri/Cargo.toml`
and `src-tauri/tauri.conf.json`). Every release raises it and adds a section to `docs/changelog.md`.
Running copies compare it with the published one and show an update button in the title bar; updating
stays manual (`git pull`, then `pnpm install`).

## What makes a change easy to merge

- **One purpose per pull request.** A bug fix, a feature or a refactor, not all three.
- **Tests for logic.** Pure functions (parsing, matching, search, state transitions) come with unit tests. UI changes should say what was checked by hand.
- **No personal data.** Paths, names and studios belong in `agenticlab.config.json`, never in the source.
- **Honest descriptions.** Say what you verified and what you did not.
- **English for code, comments, commits and docs.** The interface text is currently French; translations are welcome (see below).

Commit messages use the imperative mood and explain the why when it is not obvious:

```
Hide agent bubbles while the window is unfocused

Speech bubbles kept animating in the background and held the GPU awake.
```

## Where things live

See [docs/architecture.md](../docs/architecture.md) for the module map. As a rule of thumb:

- `src-tauri/` — the desktop shell and the session monitor (Rust).
- `src/` — the window (React, TypeScript, PixiJS):
  - `src/app/` — the shell (state, routing, title bar, status bar, side columns);
  - `src/views/` — one file per view (home, campus, beta, console);
  - `src/features/` — one folder per feature (assistant, tasks, activity, voice settings, home tools, console);
  - `src/components/` — small shared UI pieces;
  - `src/core/` — domain logic and types, with their unit tests next to them;
  - `src/campus/` — the isometric scene; `src/voice/` — the in-window listening engine;
  - `src/lib/` — pure helpers; `src/styles/` — the stylesheet, split by area and imported in cascade order.
- `relay/` — the local relay: voice, assistant, tasks, hooks, search (Node, ES modules).
- `scripts/` — command-line helpers.

## Good first contributions

- Interface translation (the UI strings are French today; an i18n layer would be a welcome addition).
- macOS and Linux support for the session monitor and the launcher.
- A packaged build that starts the relay without the dev server.
- More tests around the relay.

## Reporting bugs and asking for features

Use the issue templates. For security problems, see [SECURITY.md](SECURITY.md).

## Licence

By contributing you agree that your contribution is licensed under the [MIT License](../LICENSE).
