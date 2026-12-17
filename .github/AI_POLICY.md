# AI policy

AgenticLab is built for people who work with AI coding agents, and you are welcome to use them to contribute.
Using one does not lower the bar: **you stay the author and you answer for every line you submit.**
This page is the process to follow. A pull request that does not follow it is closed without review.

## 1. Rules

1. **Say it.** Tick the AI box in the pull request template and name the tools you used
   (for example Claude Code, Copilot, Cursor). Say which parts they wrote.
2. **Read everything.** You have read and understood every changed line, and you can explain it in review.
   "The AI wrote it" is not an answer to a review comment.
3. **One change per pull request.** Keep it small and focused. Large AI-generated rewrites, mass renames,
   or formatting sweeps are not accepted unless an issue asked for them first.
4. **Run it.** The checks pass locally (see [CONTRIBUTING.md](CONTRIBUTING.md)), and you tried the change
   in the running app. Write what you looked at in the pull request.
5. **Tests for behaviour.** New behaviour comes with tests, written or checked by you. Never weaken,
   skip or delete a test to make a change pass.
6. **No secrets, no private data.** Never paste API keys, `tools/voice.env`, your
   `agenticlab.config.json`, session transcripts, or anyone's personal data into an AI tool or into
   the repository.
7. **Licences.** Only submit code and assets you have the right to publish under the MIT licence.
   Do not paste code that a tool reproduced from another project, and do not add generated images,
   sounds or voices whose licence you do not know.
8. **No invented facts.** Check every API, option, file path and dependency the tool suggests:
   they must exist. Add a dependency only when the change needs it, and say why in the pull request.
9. **Human words.** Commit messages, pull request descriptions, issues and review replies are written
   or rewritten by you: short, factual and specific. Do not paste the tool's summary as it is.
10. **Agents follow the project's conventions.** Point your agent at this file and at
    [AGENTS.md](../AGENTS.md) before it starts. Its output must follow the same style, layout and rules as
    hand-written code.

## 2. Workflow

1. **Issue first.** Open or pick an issue, and agree on the approach before asking an agent to write code.
2. **Branch.** Work on your own branch from `main`. Never let an agent push to `main` or force-push.
3. **Brief the agent.** Give it the issue, the files involved and this policy. Keep it inside the repository:
   no access to your other folders, accounts or keys.
4. **Review its work as you would a stranger's.** Read the diff, run the app, run the checks.
   Remove dead code, stray files and leftover debugging.
5. **Commit.** Short titles in the form `scope: what changed` (five or six words). Mention AI help in
   the pull request, not as a co-author line in commits.
6. **Open the pull request** with the template filled in, AI section included.
7. **Answer the review yourself.** You may use a tool to help, but the replies and the follow-up changes
   are yours to check.

## 3. What maintainers do

- Review AI-assisted pull requests like any other, and close those that break these rules.
- Ask for smaller pull requests, more tests or an explanation when a change looks generated and unchecked.
- Never merge a change that no human on the project has read.

Questions about this policy: open an issue.
