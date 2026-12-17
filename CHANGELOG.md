# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- First open-source release under the MIT license.
- Campus view: live Claude Code sessions shown as agents in an isometric city, grouped by studio.
- Home view with the assistant core, campus widgets and a floating chat.
- Aris, a local voice assistant: speech recognition (whisper.cpp), a local language model (Ollama),
  expressive speech (ElevenLabs, with Piper as a local fallback), French and English.
- Orchestration: ask Aris to message one agent, several, a whole studio or everyone; answers are reported back.
- Task list, activity feed and hand-over journals fed by Claude Code hooks.
- Local document search (BM25) over the Markdown files of configured project folders.
- Personal-assistant tools: weather (Open-Meteo), time, machine state, optional web search (Tavily or Brave).
- Local configuration file for studios, director name, brand and paths.
