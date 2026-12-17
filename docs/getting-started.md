# Getting started

AgenticLab currently runs **from source, in development mode, on Windows 10/11**. There is no installer yet: the local relay (voice, assistant, tasks, hooks) is part of the dev server. A packaged build is on the [roadmap](../README.md#roadmap).

## 1. Prerequisites

| Tool                                                                 | Version     | Why                              |
| -------------------------------------------------------------------- | ----------- | -------------------------------- |
| [Node.js](https://nodejs.org/)                                       | 22 or newer | Front end and relay              |
| [pnpm](https://pnpm.io/)                                             | 10 or newer | Package manager                  |
| [Rust](https://rustup.rs/)                                           | stable      | Desktop shell (Tauri 2)          |
| [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) | any         | Ships with Windows 11            |
| [Claude Code](https://claude.com/claude-code)                        | recent      | The sessions AgenticLab displays |

Tauri needs the Microsoft C++ build tools; see the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

## 2. Clone and run

```sh
git clone https://github.com/ARIS-GROUP/agentic-lab.git
cd agentic-lab
pnpm install
pnpm tauri dev
```

The first run compiles the Rust side and takes a few minutes. The window then shows every Claude Code session open on the machine.

At this point you have the **campus**, the **console** and the **machine gauges**. The next steps are optional.

## 3. Configure your studios (optional)

```sh
copy agenticlab.config.example.json agenticlab.config.json
```

Edit `agenticlab.config.json` to name your studios, tell AgenticLab how to recognise them, and point it at your project folders. The file is git-ignored. See [configuration.md](configuration.md).

## 4. Install the Claude Code hooks (optional, recommended)

```sh
pnpm hooks:install
```

Hooks give AgenticLab a live activity feed, speech bubbles when agents message each other, task tracking and a short briefing for each new session. A backup of your `settings.json` is written first. See [hooks.md](hooks.md) to know exactly what is added and how to remove it.

## 5. Enable the voice assistant (optional)

Aris needs a local language model and a speech recogniser. See [voice-assistant.md](voice-assistant.md).

## Day-to-day launcher

`tools\agenticlab-dev.ps1` starts the dev server and the app without a console window, and brings the existing window back if the app is already running:

```powershell
powershell -ExecutionPolicy Bypass -File tools\agenticlab-dev.ps1            # start
powershell -ExecutionPolicy Bypass -File tools\agenticlab-dev.ps1 -Action stop
```

Logs go to `%TEMP%\agenticlab-dev`.

## Troubleshooting

| Symptom                  | Check                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------- |
| Empty campus             | Is a Claude Code session open? AgenticLab reads `~/.claude/sessions`.                  |
| Port 1440 already in use | Set `AGENTICLAB_PORT` before starting, and reinstall the hooks with the same variable. |
| No activity feed         | Run `pnpm hooks:status`; sessions opened before the install do not report.             |
| Assistant silent         | Open the Beta → Voice page: it shows which engine is missing.                          |
