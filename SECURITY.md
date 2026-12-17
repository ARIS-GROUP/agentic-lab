# Security

## Reporting a vulnerability

Please report security problems privately through
[GitHub Security Advisories](https://github.com/ARIS-GROUP/agentic-lab/security/advisories/new).
Do not open a public issue. You should get a first answer within a week.

## What AgenticLab does on your machine

AgenticLab is a local tool. Knowing what it touches helps you decide whether it fits your setup.

| Area                 | Behaviour                                                                                                                                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code sessions | Reads `~/.claude/sessions/*.json` (read-only) to list live sessions. `*.key` files are never read.                                                                                                                                                                              |
| Transcripts          | Reads only the token-usage figures of the last turn of each live session to show context fill. Conversation text is not read.                                                                                                                                                   |
| Hooks                | Optional. `pnpm hooks:install` adds hooks to `~/.claude/settings.json` that POST tool-use and end-of-turn events to the local relay. A backup is written first, and `pnpm hooks:uninstall` removes them.                                                                        |
| Local relay          | An HTTP server bound to localhost on the dev-server port (1440 by default). It has no authentication: any local process can call it, including endpoints that send a message to an agent. Requests carrying a foreign `Origin` header (a web page in your browser) are refused. |
| Agent messages       | When you ask the assistant to message an agent, a short headless `claude -p` run delivers it. This uses your Claude account and counts against your usage.                                                                                                                      |
| Microphone           | Audio is recorded only while you hold a conversation with the assistant, and is transcribed locally by whisper.cpp.                                                                                                                                                             |
| Network              | Only when configured or asked: ElevenLabs (speech, needs your key), Open-Meteo (weather, city name only), Tavily or Brave (web search, your query only). The language model runs locally through Ollama.                                                                        |
| Secrets              | API keys live in `tools/voice.env`, which is git-ignored and read only by the relay. Keys are never sent to the window.                                                                                                                                                         |
| Memory folder        | Tasks, activity log, conversation log, rules and hand-over notes are written as plain files in the configured memory folder.                                                                                                                                                    |

## Supported versions

Only the latest commit on `main` is supported while the project is in its 0.x phase.
