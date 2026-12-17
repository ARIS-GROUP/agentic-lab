# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.0] - 2026-12-17

### Added

- Aris shows images found on the web, numbered and driven by voice, and plays music or videos from YouTube
  (pause, resume, volume), with the music lowered while you talk to him.
- Aris moves an agent to another lab by voice; the agent walks there on the map. Aris stands next to the
  director as the relay.
- The microphone is granted by the app itself: no permission prompt at every launch (can be turned off).
- Large clock (digital or analog), a tabbed campus card, resizable floating panels.
- A `VERSION` file, and a title bar button that tells when a newer version is published.
- `placements` in the configuration file puts an agent in a lab by session name.

### Changed

- Studios are called labs. Agents stay at their desks, including when their session is closed.
- Vehicles come in five models and drive to the edge of the land.

## [0.1.0] - 2026-12-16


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
