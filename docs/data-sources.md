# Data sources

What AgenticLab reads, and what it deliberately does not.

## Used

| Source                                                   | Status                      | Use                                                                                      |
| -------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------- |
| `~/.claude/sessions/<pid>.json` (or `CLAUDE_CONFIG_DIR`) | **Undocumented**, read-only | Live sessions: pid, session id, folder, name, status (busy / idle / waiting), start time |
| Process list (Windows API through `sysinfo`)             | Stable                      | Memory and CPU per session, machine totals                                               |
| Claude Code hooks (optional)                             | Official                    | Tool use, prompts, end of turn, compaction, session start                                |
| Last `usage` entry of a live session's transcript        | Undocumented                | Context-window fill only; message text is not read                                       |

A session is shown only when its process exists **and** the process start time matches the registry entry (±2 s). Otherwise the entry is counted as stale (reused pid, or a session that ended without cleaning up).

`*.key` files in the sessions folder are never read.

## Not used

| Source                                  | Why                                         |
| --------------------------------------- | ------------------------------------------- |
| OAuth usage endpoints                   | Private, undocumented API                   |
| Conversation text in `projects/*.jsonl` | Private content; only token counts are read |

## Measurements

- Available memory is `ullAvailPhys` (includes the standby cache); used memory is total minus available.
- Per-session memory is the working set and private bytes of the main `claude.exe` process only.
- Per-session CPU is a share of the whole machine.
- AgenticLab's own figure is the sum of the private bytes of the app and its WebView2 processes.

The registry format belongs to Claude Code and may change without notice. The parser tolerates missing fields; if a future version breaks it, the campus is empty and the status bar says why.
