<div align="center">

<img src="src-tauri/icons/128x128@2x.png" alt="AgenticLab" width="112" />

# AgenticLab

**A live campus for your Claude Code sessions.**<br/>
See what every agent is doing — and talk to them.

[![CI](https://github.com/ARIS-GROUP/agentic-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/ARIS-GROUP/agentic-lab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Platform: Windows](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078d4)
![Status: alpha](https://img.shields.io/badge/status-alpha-orange)

</div>

<p align="center">
  <img src="docs/images/campus.png" alt="The campus view: each Claude Code session is an agent at a desk, grouped by studio" width="100%" />
</p>

Running several Claude Code sessions at once, you lose track: one finished ten minutes ago, one is waiting for an answer, one is about to run out of context. AgenticLab puts them all in one window, and gives you a local voice assistant that knows what they are doing and can pass your requests on.

Everything runs on your machine. No account, no telemetry.

## ✨ Features

|                  |                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| **Campus**       | Each session is an agent at a desk, grouped by studio: busy, waiting for you, or idle.           |
| **Home**         | The assistant at the centre, with a tool dock: conversation, tasks, browser, video, machine.     |
| **Console**      | Agent network, per-agent memory, CPU and context-window fill.                                    |
| **Activity**     | Requests, commands, file edits and replies of every agent, live.                                 |
| **Tasks**        | Hand a task to an agent: queued, delivered when it is free, closed when it reports back.         |
| **Voice**        | Aris listens, answers aloud and messages one agent, a studio or everyone. French and English.    |
| **Search**       | Aris searches the Markdown files of your project folders locally, without spending model tokens. |
| **Your studios** | Names, colours, matching rules and folders live in a local configuration file.                   |

## 🚦 Status

AgenticLab is **alpha** software, built for daily personal use and opened up so others can use and improve it.

- Runs **from source, in development mode, on Windows**. There is no installer yet.
- The interface text is **French**. The assistant answers in French or English.
- Reads Claude Code's session registry, an **undocumented** format that may change.
- The voice assistant is **optional**; the views work without it.

## 🚀 Quick start

```sh
git clone https://github.com/ARIS-GROUP/agentic-lab.git
cd agentic-lab
pnpm install
pnpm tauri dev
```

You need Node.js 22+, pnpm, the Rust toolchain and Claude Code. Open a Claude Code session and it appears on the campus.

Optionally:

```sh
copy agenticlab.config.example.json agenticlab.config.json   # your studios and folders
pnpm hooks:install                                           # live activity, tasks, briefings
```

Full instructions: [Getting started](docs/getting-started.md).

## 📚 Documentation

| Page                                       | What it covers                                      |
| ------------------------------------------ | --------------------------------------------------- |
| [Getting started](docs/getting-started.md) | Prerequisites, first run, launcher, troubleshooting |
| [Configuration](docs/configuration.md)     | Studios, folders, keys, environment variables       |
| [Claude Code hooks](docs/hooks.md)         | What is installed, why, and how to remove it        |
| [Voice assistant](docs/voice-assistant.md) | Engines, setup, what you can ask, privacy           |
| [Architecture](docs/architecture.md)       | How the pieces fit together, module map             |
| [Data sources](docs/data-sources.md)       | What is read from Claude Code and what is not       |
| [Changelog](docs/changelog.md)             | What changed, version by version                    |
| [Credits](docs/credits.md)                 | Contributors, fonts, icons and third-party licences |
| [Security](.github/SECURITY.md)            | What the app touches on your machine                |

## 🧩 How it works

<p align="center">
  <img src="docs/images/architecture.svg" alt="Claude Code feeds the session monitor and the local relay; both feed the window. The relay uses whisper.cpp, Ollama and a speech engine." width="100%" />
</p>

- **Session monitor** (Rust) — reads the session registry and the process list once a second.
- **Local relay** (Node) — receives hook events, keeps tasks and the activity feed, runs the assistant, delivers messages to agents.
- **Window** (React, PixiJS) — draws the campus and the dashboards.

## 🗺️ Roadmap

- A packaged build with the relay as a standalone process.
- Interface translations.
- macOS and Linux support.
- Faster delivery of messages to agents.

## 🤝 Contributing

Contributions are welcome: see [CONTRIBUTING.md](.github/CONTRIBUTING.md) and the [Code of Conduct](.github/CODE_OF_CONDUCT.md).
Using an AI coding agent? Follow the [AI policy](.github/AI_POLICY.md) and point your agent at [AGENTS.md](AGENTS.md).

## 📄 License

[MIT](LICENSE) © ARIS GROUP and AgenticLab contributors.

AgenticLab is an independent project, not affiliated with or endorsed by Anthropic. "Claude" and "Claude Code" are trademarks of Anthropic.
