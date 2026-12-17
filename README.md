<div align="center">

# AgenticLab

**A live campus for your Claude Code sessions — see what every agent is doing, and talk to them.**

[![CI](https://github.com/ARIS-GROUP/agentic-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/ARIS-GROUP/agentic-lab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Platform: Windows](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078d4)
![Status: alpha](https://img.shields.io/badge/status-alpha-orange)

</div>

When you run several Claude Code sessions at once, you lose track: one finished ten minutes ago, one is waiting for an answer, one is about to run out of context. AgenticLab puts them all in one window. Each session is an agent at a desk, grouped by studio, with its state, its recent activity and its tasks — and a local voice assistant that can answer questions about them or pass your requests on.

Everything runs on your machine. No account, no telemetry.

## Features

- **Campus view** — an isometric city where each session is an agent in its studio: busy, waiting for you, or idle. Idle agents wander off; agents with nothing to do go and sleep at the hotel.
- **Home view** — the assistant at the centre, a summary of the campus, and a floating chat.
- **Console** — a dense dashboard: studios, agent network, per-agent memory, CPU and context-window fill.
- **Activity feed** — requests, commands, file edits and replies of every agent, live, through Claude Code hooks.
- **Tasks** — hand a task to an agent; it is queued, delivered when the agent is free, and closed when the agent reports back.
- **Aris, a local voice assistant** — speech recognition with whisper.cpp, a local model through Ollama, expressive speech. Ask who is busy, what an agent is doing, where a project stands, or tell it to message one agent, a studio, or everyone. French and English.
- **Document search** — Aris searches the Markdown files of your project folders locally (BM25), without spending model tokens.
- **Your own studios** — names, colours, matching rules and folders live in a local configuration file.

## Status

AgenticLab is **alpha** software, built for daily personal use and opened up so others can use and improve it.

- It runs **from source in development mode on Windows**. There is no installer yet.
- The interface text is **French**. The assistant answers in French or English.
- It reads Claude Code's session registry, an **undocumented** format that may change.
- The voice assistant is **optional**; the views work without it.

## Quick start

```sh
git clone https://github.com/ARIS-GROUP/agentic-lab.git
cd agentic-lab
pnpm install
pnpm tauri dev
```

You need Node.js 22+, pnpm, the Rust toolchain and Claude Code. Open a Claude Code session and it appears on the campus.

Then, optionally:

```sh
copy agenticlab.config.example.json agenticlab.config.json   # your studios and folders
pnpm hooks:install                                           # live activity, tasks, briefings
```

Full instructions: [docs/getting-started.md](docs/getting-started.md).

## Documentation

| Page                                       | What it covers                                      |
| ------------------------------------------ | --------------------------------------------------- |
| [Getting started](docs/getting-started.md) | Prerequisites, first run, launcher, troubleshooting |
| [Configuration](docs/configuration.md)     | Studios, folders, keys, environment variables       |
| [Claude Code hooks](docs/hooks.md)         | What is installed, why, and how to remove it        |
| [Voice assistant](docs/voice-assistant.md) | Engines, setup, what you can ask, privacy           |
| [Architecture](docs/architecture.md)       | How the pieces fit together, module map             |
| [Data sources](docs/data-sources.md)       | What is read from Claude Code and what is not       |
| [Security](SECURITY.md)                    | What the app touches on your machine                |

## How it works

```mermaid
flowchart LR
  subgraph Claude Code
    S[Sessions registry<br/>~/.claude/sessions]
    H[Hooks<br/>tool use, end of turn]
  end
  subgraph AgenticLab
    M[Session monitor<br/>Rust, 1 Hz]
    R[Local relay<br/>Node]
    W[Window<br/>React + PixiJS]
  end
  S --> M --> W
  H --> R --> W
  W <-->|voice, chat, tasks| R
  R -->|speech to text| Wh[whisper.cpp]
  R -->|answers| O[Ollama]
  R -->|messages to agents| C[claude -p]
```

- The **session monitor** (Rust) reads the session registry and the process list once a second and pushes a snapshot to the window.
- The **relay** (Node) receives hook events, keeps the task list and the activity feed, runs the assistant, and delivers messages to agents.
- The **window** (React, PixiJS) draws the campus and the dashboards.

## Roadmap

- A packaged build with the relay as a standalone process.
- Interface translations.
- macOS and Linux support.
- Faster delivery of messages to agents.

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Please read the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE) © ARIS GROUP and AgenticLab contributors.

AgenticLab is an independent project. It is not affiliated with or endorsed by Anthropic. "Claude" and "Claude Code" are trademarks of Anthropic.
