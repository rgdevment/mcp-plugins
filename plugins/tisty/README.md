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
done and you confirm it in the app, and with Tisty 1.58 or later it asks to
reopen one closed too soon, which you decide in the app too.

**Your agents' work, in the open.** Through Tisty, an agent plans in
documents and works in tasks: it writes the plan, what it found and what it
decided as Markdown, breaks the work into tasks with steps and ticks them off as
it goes. Nothing stays buried in a chat: every stage lands in Tisty, on your
computer, where you can follow it as it happens and audit it later. When it says
a task is done, you are the one who closes it.

## Install

In Claude Code:

```console
/plugin install tisty --marketplace rgment-dev/mcp-plugins
```

In Cursor, from the [Cursor Directory](https://cursor.directory/plugins).

## What it needs

The Tisty app, installed and opened once. Its door for assistants comes open on
its own, and Settings › Agents closes it. The plugin finds it by itself: the
Microsoft Store copy, the Windows installer's, `/Applications` on a Mac,
Homebrew or your PATH, and uses the newest when there are several. It talks to
the app's own MCP server, so what your assistant writes always matches the
version of your data. This link makes no network calls of its own; what your
assistant reads goes to the service it uses.

| Install Tisty | |
| --- | --- |
| Windows | [Microsoft Store](https://apps.microsoft.com/detail/9PGVWXD8X93N) or `winget install rgdevment.Tisty` |
| macOS | `brew tap rgment-dev/tap && brew trust rgment-dev/tap && brew install --cask rgment-dev/tap/tisty` |
| Every way | [Installation guide](https://www.tisty.app/docs/installation/) |

Without Tisty, the assistant gets one tool, `install_tisty`, that tells you how
to get it. If Tisty lives somewhere unusual, set `TISTY_PATH` to the full path
of its `tisty` command.

## Hooks

From 1.4.0 the plugin also brings Tisty's hooks to Claude Code, and the Gemini
CLI extension brings them to Gemini CLI. When a session starts, your agent gets
the tasks it left open and what moved, in about 2,000 characters. Before it
writes a prose note outside a repository, it is asked once whether that belongs
in Tisty. When a turn edited files and wrote nothing in Tisty, or ticked every
step without saying the task done, the turn is handed back once so it records
what moved with the proof. After a `git push`, a `gh pr create` or a
`gh pr merge`, it is asked to record the pull request on its task, or the branch
while it has none (Tisty 1.56 or later).
They need a Tisty whose command line has `tisty hook`; with an older one they
stay silent.
Tisty's Settings › Agents adds the same hooks to Cursor, GitHub Copilot, Codex
and Antigravity, and its switch **Remind it when a turn starts and ends** turns
them off.

From 1.8.0, with Tisty 1.57 or later, the hooks also count each skill your
agent uses: in Claude Code when the agent calls it or you type `/name`, in
Gemini CLI when it is activated. Tisty keeps only the skill's name, the agent,
who chose it and when, for 30 days, and shows it on the skill's card.
**Measure the use of hooks and skills**, in Settings › Agents › Agents folder,
turns it off; the plugin's hooks still call Tisty, which then notes nothing.

## Skills

Since 1.7.0 the plugin brings no skills: the Tisty app writes its own, next to
the recipes they lead to, into the folders your assistant reads, Claude Code's
`~/.claude/skills` included. That way each skill is there once, and it is
always the one your Tisty serves. They come with the yes that connects an
agent, in Tisty's **Settings › Agents**, and need Tisty 1.52.0; if this plugin
connected Claude Code, turn them on there, in **Tisty's skills**.

With an older plugin, Claude Code also lists the skills it brought, such as a
second `tisty-handoff`; updating the plugin takes them away. The Gemini CLI
extension reads `GEMINI.md` as its context. To tidy what Tisty keeps, ask for
the `tidy` prompt (before Tisty 1.52, `consolidate`).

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
- [Issues with the plugin](https://github.com/rgment-dev/mcp-plugins/issues),
  [issues with Tisty](https://github.com/rgment-dev/Tisty/issues)

Apache-2.0. Tisty itself is AGPL-3.0.
