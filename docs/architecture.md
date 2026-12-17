# Architecture

AgenticLab is three cooperating parts on one machine.

```mermaid
flowchart TB
  subgraph Desktop["Desktop shell — Rust (src-tauri/)"]
    M[Session monitor<br/>one thread, 1 Hz]
  end
  subgraph Window["Window — React + PixiJS (src/)"]
    V[Views: home, campus, console, activity, voice]
    Sc[Isometric scene]
  end
  subgraph Relay["Local relay — Node (relay/)"]
    Rt[HTTP routes]
    Ch[Assistant turn]
    Tk[Task list]
    Fd[Activity feed]
  end
  M -- "monitor://snapshot" --> V --> Sc
  Hooks[Claude Code hooks] -- POST /__agenticlab/hook --> Fd
  V <-- "fetch + live events" --> Rt
  Rt --> Ch
  Rt --> Tk
  Tk -- "claude -p" --> Agents[Claude Code sessions]
```

| Part          | Language                       | Role                                                   |
| ------------- | ------------------------------ | ------------------------------------------------------ |
| Desktop shell | Rust, Tauri 2                  | Window, tray, single instance, and the session monitor |
| Window        | TypeScript, React 19, PixiJS 8 | Everything you see                                     |
| Relay         | JavaScript (ES modules), Node  | Voice, assistant, tasks, hooks, document search        |

In development the relay runs inside the Vite dev server as a plugin (`vite.config.ts`), which is why the app currently runs from source.

## Desktop shell (`src-tauri/`)

```
src/lib.rs               window, tray, single instance, IPC commands
src/model.rs             types serialised to the window (Snapshot, SessionInfo, SystemSample)
src/monitor/mod.rs       the monitoring thread: registry + process list → snapshot
src/monitor/registry.rs  reader for Claude Code's session registry
```

The monitor emits `monitor://snapshot` only when something changed, or every two seconds. Closing the window hides it in the tray; starting the app again brings the existing window back.

| Event                 | Payload                                                                 |
| --------------------- | ----------------------------------------------------------------------- |
| `monitor://snapshot`  | verified sessions, machine metrics, collector health                    |
| `app://visible`       | window shown / hidden / minimised (the scene stops ticking when hidden) |
| `app://focused`       | focus changes (the scene lowers its frame rate in the background)       |
| `app://always-on-top` | state of the always-on-top toggle                                       |

## Window (`src/`)

```
main.tsx                  entry point: loads the local configuration, then renders; imports the stylesheet
app/                      the shell
  App.tsx                 shared state, routing between the views, layout
  TitleBar.tsx            top bar: brand, section tabs, summary, microphone, always on top, window buttons
  StatusBar.tsx           bottom bar: live feed, voice engines, counters
  StudiosRail.tsx         left rail of the city and beta views: studios, status filter, machine load
  SideDocks.tsx           right column: chat (beta), selected agent, tasks, event journal
  useEngines.ts           state of the voice engines
  useHookMessages.ts      messages between agents (Claude Code hook) → journal and city bubbles
views/                    one file per view
  navigation.ts           view names and the keys that remember the current view
  Home.tsx                Aris core, widgets, floating panels, tool dock
  Campus.tsx              the city: canvas host, legend, in-game chat
  Beta.tsx                beta page switch and agent filter
  Console.tsx             console: indicators, agent network, studio lanes
features/
  assistant/              ArisOrb.tsx (core / voice button, chat, speech), campusContext.ts
  tasks/                  Tasks.tsx: task list, useTasks(), addTask()
  activity/               Activity.tsx: activity feed
  voice-settings/         VoicePanel.tsx: voice settings and diagnostics
  home/                   tool dock, floating panels (browser, video, settings), home widgets, their preferences
  console/                Kpi, Topology (agent network), Lane (studio column of agent cards)
components/               small shared UI: Dock, Gauge, Spark, Mix, Inspector, Rich, WindowControls
core/                     domain logic and types, no React components (unit tests next to them)
  types.ts                mirror of the Rust types
  config.ts               configuration received from the relay (director, brand, studios)
  studios.ts              studios and jobs; default studios and applyStudios()
  agents.ts               SessionInfo → AgentView (identity, studio, job)
  pseudos.ts              display names
  status.ts               agent statuses and counts
  groups.ts               agents grouped by studio
  history.ts              chart samples and the transition log built from snapshots
campus/scene.ts           the isometric campus (PixiJS, drawn procedurally — no image assets)
voice/                    in-window listening: wake word, voice activity, end of speech (ONNX Runtime Web)
lib/                      pure helpers: time and plural formatting, URLs
styles/                   the stylesheet, split by area: base/, shell/, console/, assistant/, home/ and one file
                          per page (campus, voice, tasks, activity, beta); index.css imports them in cascade order
```

Imports flow one way: `core` and `lib` → `components` → `features` → `views` → `app`. The scene depends only on `AgentView`; it knows nothing about Claude Code or the relay.

## Relay (`relay/`)

Pure modules — no file system, no network, no configuration at import time. These carry the unit tests.

| Module         | Responsibility                                                        |
| -------------- | --------------------------------------------------------------------- |
| `text.mjs`     | normalisation, tokens, stop words, phonetic key, edit distance        |
| `names.mjs`    | default display names, resolving spoken agent names                   |
| `search.mjs`   | in-memory BM25 index and query expansion                              |
| `phrases.mjs`  | yes/no, "remember" commands, ghost-phrase filter, message composition |
| `messages.mjs` | task messages and the task-closing marker                             |
| `weather.mjs`  | weather codes and spoken sentences                                    |
| `origin.mjs`   | cross-site request guard                                              |

Stateful modules.

| Module          | Responsibility                                                    |
| --------------- | ----------------------------------------------------------------- |
| `config.mjs`    | configuration file, environment variables, every path             |
| `agents.mjs`    | live sessions, display names, offline agents                      |
| `tasks.mjs`     | task state machine and dispatch                                   |
| `feed.mjs`      | activity feed and hand-over journals                              |
| `hooks.mjs`     | Claude Code hook events and the session-start briefing            |
| `context.mjs`   | context-window fill per session                                   |
| `docs.mjs`      | walks the document roots and feeds the index                      |
| `memory.mjs`    | assistant rules, memory and settings                              |
| `journal.mjs`   | structured journal of the conversations, and the feedback on them |
| `speech.mjs`    | Whisper server, Piper, ElevenLabs                                 |
| `listening.mjs` | serves the models and runtime of the in-window listening engine   |
| `llm.mjs`       | Ollama helpers                                                    |
| `tools.mjs`     | machine state and web search                                      |
| `claude.mjs`    | delivering a message through a headless Claude Code run           |
| `prompt.mjs`    | the assistant's system prompt                                     |
| `chat.mjs`      | one assistant turn, as ordered steps                              |
| `routes.mjs`    | HTTP route table                                                  |
| `events.mjs`    | live events pushed to the window                                  |
| `index.mjs`     | Vite plugin wiring                                                |

### One assistant turn

`chat.mjs` handles a sentence as a sequence of steps; the first that applies answers:

1. A pending confirmation (yes / no).
2. Built-in tools: time, date, machine state, weather.
3. "Remember that…" / "New rule: …".
4. "Repeat" and "What did X say?".
5. An order to message agents — sent at once, or confirmed first for three agents or more.
6. A web search, when asked for.
7. Otherwise the local model answers, given the live campus state, the recent activity of the agent being discussed, and the best excerpts from the document search.

Steps 1 to 6 are deterministic: the model is never asked to decide whether to send a message.

### Tasks

```
queued → sending → in progress → done | blocked
```

One task per agent at a time. A task is held while the agent's context window is nearly full. It closes when the agent's reply ends with the marker `TACHE <n> FAITE` or `TACHE <n> BLOQUEE`, picked up through the `Stop` hook.

## Memory folder

Plain files, so agents and humans can read them:

```
agents/pseudos.json      display names
taches/taches.json|md    task list
activite/<date>.jsonl    activity feed
reprises/<agent>.md      hand-over journals
appris/<studio>.md       what each studio learned from finished tasks
aris/                    assistant rules, memory, voice preference, conversation log
```

Folder and file names are French for historical reasons; renaming them is a welcome contribution that needs a migration.

## Testing

| Layer                                     | Tool                              | Scope                            |
| ----------------------------------------- | --------------------------------- | -------------------------------- |
| Relay pure modules, window logic, scripts | Vitest                            | `pnpm test`                      |
| Session registry parser                   | `cargo test`                      | `src-tauri`                      |
| Types                                     | `tsc`                             | `pnpm typecheck`                 |
| Style                                     | ESLint, Prettier, rustfmt, clippy | `pnpm lint`, `pnpm format:check` |

`vitest.config.ts` is separate from `vite.config.ts` so that tests never start the relay.
