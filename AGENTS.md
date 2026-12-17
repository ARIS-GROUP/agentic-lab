# Instructions for AI coding agents

You are helping someone contribute to AgenticLab. Read [.github/AI_POLICY.md](.github/AI_POLICY.md) and
[.github/CONTRIBUTING.md](.github/CONTRIBUTING.md) first; they apply to you.

## Ground rules

- Work only inside this repository, on a branch. Never push to `main`, never force-push, never rewrite history.
- Never read, print, copy or commit `tools/voice.env`, `agenticlab.config.json`, `.env*` or `*.key` files.
- One focused change per task. Do not reformat, rename or "tidy" code you were not asked to touch.
- Do not add a dependency unless the task needs it; say why.
- Never weaken, skip or delete a test to make a change pass.
- Before you say the work is done, run:

  ```sh
  pnpm typecheck && pnpm lint && pnpm format:check && pnpm test
  cargo test --manifest-path src-tauri/Cargo.toml   # when Rust code changed
  ```

  Report what passed, what failed, and what you could not check (for example the running app).

## Conventions

- Code comments and docs in English; text shown in the app in French. No long dashes in that text.
- TypeScript and React in `src/`, the local relay in `relay/` (plain ES modules), Rust in `src-tauri/`.
- Commit titles: `scope: what changed`, five or six words. No co-author lines.
- A release raises `VERSION` (and the same version in `package.json`, `src-tauri/Cargo.toml`,
  `src-tauri/tauri.conf.json`) and adds a section to `docs/changelog.md`.
