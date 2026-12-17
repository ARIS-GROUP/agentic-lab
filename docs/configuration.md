# Configuration

Everything personal lives in two git-ignored files:

| File                                       | Purpose                                |
| ------------------------------------------ | -------------------------------------- |
| `agenticlab.config.json` (repository root) | Studios, director name, brand, folders |
| `tools/voice.env`                          | API keys for optional online services  |

Both have a tracked example next to them. Every key is optional.

## `agenticlab.config.json`

```jsonc
{
  // Name shown on the director's office and used by the assistant's prompts.
  "director": "Director",

  // Text in the top bar.
  "brand": { "name": "AGENTIC LAB", "by": "" },

  // Where tasks, activity logs, assistant rules and hand-over notes are stored.
  "memoryDir": "~/.agenticlab/memory",

  // Folder holding the speech engines (see voice-assistant.md for the layout).
  "voiceDir": "tools/voice-bin",
  "extraVoiceDirs": [],

  // Project folders whose Markdown files the assistant may search.
  "docRoots": [{ "studio": "Game Studio", "dir": "~/projects/my-game" }],

  // Optional sentence appended to the briefing each new Claude Code session receives.
  "agentReplyStyle": "",

  // Optional extra word pairs for the document search, e.g. { "character": ["metahuman"] }.
  "searchSynonyms": {},

  // Optional: puts an agent in a studio, by session name, whatever its folder.
  "placements": { "research-1": "game" },

  "studios": [
    {
      "id": "game",
      "label": "Game Studio",
      "tagline": "Game development",
      "match": "game", // regular expression tested against the session folder, then its name
      "prefix": "game-", // a session named "game-…" always belongs to this studio
      "accent": "#ff9f43",
      "floor": ["#2a2140", "#2f2548"],
      "wall": "#3a2d5c",
      "desk": "#8a5a3c",
      "decor": "arcade", // arcade | bunker | lab | lounge
    },
  ],
}
```

Paths accept `~` for the home folder; relative paths are resolved from the repository root.

### How a session is assigned to a studio

1. It is listed in `placements`.
2. Otherwise its name starts with a studio `prefix`.
3. Otherwise its working folder matches a studio `match`.
4. Otherwise its name matches a studio `match`.
5. Otherwise it appears under _Freelance_.

You can override the result for one agent from the inspector; the choice is remembered on this machine.

## `tools/voice.env`

```ini
ELEVENLABS_API_KEY=...   # expressive speech (optional; Piper is used otherwise)
TAVILY_API_KEY=...       # web search (optional)
BRAVE_API_KEY=...        # web search, used when no Tavily key is set
```

Keys are read by the relay on each request and never sent to the window.

## Environment variables

| Variable                | Default                   | Purpose                                                 |
| ----------------------- | ------------------------- | ------------------------------------------------------- |
| `AGENTICLAB_PORT`       | `1440`                    | Dev-server and relay port                               |
| `AGENTICLAB_MEM`        | from config               | Memory folder                                           |
| `AGENTICLAB_VOICE_DIR`  | from config               | Speech-engine folder                                    |
| `AGENTICLAB_CHAT_MODEL` | `gemma4:e4b`              | Ollama model used by the assistant                      |
| `AGENTICLAB_CHAT_KEEP`  | `2m`                      | How long the model stays loaded after the last sentence |
| `AGENTICLAB_CLAUDE`     | `~/.local/bin/claude.exe` | Claude Code executable used to deliver messages         |
| `CLAUDE_CONFIG_DIR`     | `~/.claude`               | Claude Code configuration folder                        |
