# Claude Code hooks

AgenticLab can show live sessions without any hook. Hooks add everything that needs to know _what a session is doing_:

- the activity feed (requests, commands, file edits, replies);
- speech bubbles when one agent messages another;
- task tracking (a task closes when the agent ends its reply with the agreed marker);
- hand-over journals and compaction notes;
- a short briefing injected when a session starts (its display name, its teammates, where the shared memory lives).

## Install, check, remove

```sh
pnpm hooks:install     # writes ~/.claude/settings.json.before-agenticlab.bak first
pnpm hooks:status
pnpm hooks:uninstall
```

The script only adds or removes its own entries; your other hooks and settings are left alone. Running it twice is safe.

## What is added

| Event              | Matcher                                                              | Mode                                    |
| ------------------ | -------------------------------------------------------------------- | --------------------------------------- |
| `PreToolUse`       | `Bash\|PowerShell\|Edit\|Write\|NotebookEdit\|Agent\|SendMessage\|…` | asynchronous                            |
| `Stop`             | —                                                                    | asynchronous                            |
| `UserPromptSubmit` | —                                                                    | asynchronous                            |
| `PostCompact`      | —                                                                    | asynchronous                            |
| `SessionStart`     | —                                                                    | synchronous (its reply is the briefing) |

Each hook runs one command:

```sh
curl -s -m 2 -X POST -H "Content-Type: application/json" --data-binary @- http://localhost:1440/__agenticlab/hook
```

It posts the event payload to the local relay and nothing else. When AgenticLab is not running, the request fails silently within two seconds and the session is not affected.

## Privacy

Hook payloads include the prompt you typed and the last assistant message of a turn. They are kept on your machine, in the memory folder (`activite/<date>.jsonl`). Nothing is sent elsewhere.

## A different port

Set `AGENTICLAB_PORT` both when starting the app and when installing the hooks:

```powershell
$env:AGENTICLAB_PORT = 1500; pnpm hooks:install
```
