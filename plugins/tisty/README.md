# Tisty for assistants

<img src="assets/logo.png" width="96" height="96" alt="Tisty"/>

[Tisty](https://www.tisty.app/) is shared working memory for you and your AI
agent: notes, documents and tasks in local Markdown, for Windows and macOS.
Ideas caught on the fly wait as sticky notes on the Ideas sheet, to become a
task or go into a document later. Your agent forgets everything when
the session ends; with this plugin it picks up where it left off, asking what
moved since last time and reading a long document by its outline and one section
instead of the whole file. It connects your assistant to the Tisty app on your
computer: it files tasks with steps and dates, writes and edits documents
passage by passage, changes their tables by rows and columns, draws diagrams in
Mermaid, files them into folders, jots and sorts ideas with you and searches
open and archived work. It never closes or deletes anything: it says a task is
done and you confirm it in the app.

**Your agents' work, in the open.** Through Tisty, an agent plans in
documents and works in tasks: it writes the plan, what it found and what it
decided as Markdown, breaks the work into tasks with steps and ticks them off as
it goes. Nothing stays buried in a chat: every stage lands in Tisty, on your
computer, where you can follow it as it happens and audit it later. When it says
a task is done, you are the one who closes it.

## Install

In Claude Code:

```console
/plugin install tisty --marketplace rgdevment/mcp-plugins
```

In Cursor, from the [Cursor Directory](https://cursor.directory/plugins).

## What it needs

The Tisty app, installed and opened once. Its door for assistants comes open on
its own, and Settings › Agents closes it. The plugin finds it by itself: the
Microsoft Store copy, the Windows installer's, `/Applications` on a Mac,
Homebrew or your PATH, and uses the newest when there are several. It talks to
the app's own MCP server, so what your assistant writes always matches the
version of your data. Nothing leaves your computer.

| Install Tisty | |
| --- | --- |
| Windows | [Microsoft Store](https://apps.microsoft.com/detail/9PGVWXD8X93N) or `winget install rgdevment.Tisty` |
| macOS | `brew tap rgdevment/tap && brew trust rgdevment/tap && brew install --cask tisty` |
| Every way | [Installation guide](https://www.tisty.app/docs/installation/) |

Without Tisty, the assistant gets one tool, `install_tisty`, that tells you how
to get it. If Tisty lives somewhere unusual, set `TISTY_PATH` to the full path
of its `tisty` command.

## Hooks

From 1.4.0 the plugin also brings Tisty's hooks to Claude Code, and the Gemini
CLI extension brings them to Gemini CLI. When a session starts, your agent gets
the tasks it left open and what moved, in about 2,000 characters. Before it
writes a prose note outside a repository, it is asked once whether that belongs
in Tisty. When a turn edited files and wrote nothing in Tisty, or pushed a
branch, opened or merged a pull request, or ticked every step without saying the
task done, the turn is handed back once so it records what moved with the proof.
They need a Tisty whose command line has `tisty hook`; with an older one they
stay silent.
Tisty's Settings › Agents adds the same hooks to Cursor, GitHub Copilot, Codex
and Antigravity, and its switch **Remind it when a turn starts and ends** turns
them off.

## Skills

Three short skills tell your assistant when to reach for Tisty, and each sends
it to a recipe Tisty itself serves, so they never fall behind the app:

- `tisty`, when work of several steps starts or something will be read later:
  the work becomes one task with its steps, linked to its documents; a recipe
  or a reference becomes a document, and an idea goes on the Ideas sheet.
- `tisty-catch-up`, for «where were we?» or «what's on today?»: it only reads.
- `tisty-handoff`, for «leave it ready»: the next session finds where things
  stand in a task, never in a loose file.

The recipes come with Tisty 1.52.0; an older Tisty answers with its general
rules instead. Claude Code and Cursor load all three; the Gemini CLI extension
reads the `tisty` skill as its context. To tidy what Tisty keeps, ask for the
`tidy` prompt (before Tisty 1.52, `consolidate`).

## Any other assistant

The same launcher is on npm as `tisty-mcp`, for assistants that take an MCP
server by command, such as VS Code:

```json
{
  "servers": {
    "tisty": { "command": "npx", "args": ["-y", "tisty-mcp"] }
  }
}
```

Use this plugin or Tisty's Settings › Agents, not both, so the assistant
does not run Tisty's server twice. The chat on claude.ai cannot reach servers
on your computer; Claude Code and Claude Desktop can.

## Learn more

- [Agents and MCP](https://www.tisty.app/docs/agents-and-mcp/)
- [What an assistant may do](https://www.tisty.app/docs/mcp-permissions/)
- [MCP tools](https://www.tisty.app/docs/mcp-tools/)
- [Privacy](https://www.tisty.app/privacy/)
- [Issues with the plugin](https://github.com/rgdevment/mcp-plugins/issues),
  [issues with Tisty](https://github.com/rgdevment/Tisty/issues)

Apache-2.0. Tisty itself is AGPL-3.0.
