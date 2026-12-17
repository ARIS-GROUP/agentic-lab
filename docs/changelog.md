# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.3.2] - 2026-12-17

### Changed

- Aris is more communicative: a soft chime as soon as he takes a request, a wait sentence after 650 ms in
  French or English, spoken steps for the campus, tasks, documentation, time and weather, and a composed,
  lively style that says what he checked and offers the next step.

### Fixed

- "Add a rule that …" and "ajoute une règle : …" are saved as rules instead of only being claimed.
- The Home chat panel fits its tables to its width instead of cutting them, and opens larger.

## [0.3.1] - 2026-12-17

### Fixed

- Aris gives the time of the city asked for ("what time is it in Toronto"), not the PC's.
- "Parle avec la voix de Will" switches Aris to that voice at once instead of saving the sentence as a rule.

## [0.3.0] - 2026-12-17

### Added

- Launch lock (Settings, Security): Windows Hello or a 6-digit code (TOTP), a main method and a fallback, all
  local to the PC. The relay refuses everything while the app is locked.
- API keys set from the settings, written to `tools/voice.env` and never shown again.
- English, French and Spanish, English by default, translated in `src/i18n/locales` (contributor guide in
  CONTRIBUTING). A first launch screen asks the language and whether to protect the app, once.
- Personalisation: app name or logo, six themes and an accent colour. Credits page with licences.
- Aris: mirrored voice bars, a choice of local model with a check of the machine, and a game mode on the
  processor.
- Settings in their own window, with a search; browser window with the app's title bar.

### Changed

- Home widgets: equalizer machine rows, large clock with four looks, panels that always fit the window.

### Security

- Fixes from a review: Host check against DNS rebinding, single-use codes and a persisted attempt limit,
  fail-closed settings, changes proven with the method in use, no local addresses in the browser window.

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
