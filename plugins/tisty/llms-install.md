# Installing Tisty's MCP server

These steps are for an assistant setting up Tisty for the person, such as Cline.
Tisty is a desktop app for Windows and macOS: shared working memory for the
person and their AI agent, with notes, documents and tasks in local Markdown.
The agent reaches it through Tisty's own MCP server. The `tisty-mcp` launcher
on npm finds the installed app and starts that server locally over stdio. It
needs Node.js, and no API key, account or network beyond fetching the launcher
once.

## 1. Make sure Tisty is installed

Ask the person whether Tisty is installed. If it is not, they install it from
one of these, then open it once:

- Windows: [Microsoft Store](https://apps.microsoft.com/detail/9PGVWXD8X93N) or
  `winget install rgdevment.Tisty`
- macOS, with Homebrew:

  ```sh
  brew tap rgment-dev/tap
  brew trust rgment-dev/tap
  brew install --cask rgment-dev/tap/tisty
  ```

- Every other way: [installation guide](https://www.tisty.app/docs/installation/)

## 2. Add the server

Add this entry to the MCP settings file (for Cline, `cline_mcp_settings.json`),
keeping every other server that is already there:

```json
{
  "mcpServers": {
    "tisty": {
      "command": "npx",
      "args": ["-y", "tisty-mcp"]
    }
  }
}
```

There is nothing to configure. Only if Tisty is installed somewhere unusual, add
`"env": { "TISTY_PATH": "<full path of its tisty command>" }`.

## 3. Check it

Restart the assistant if it was open before Tisty was installed, then list the
server's tools. Tisty's 15 tools include `workspace_help`, `workspace_search`,
`workspace_read`, `task_create` and `doc_create`. Call `workspace_help` with
`kind: "rules"`: it answers with the basics of working in Tisty. If the only
tool is `install_tisty`, the launcher did not find Tisty: call it and pass its
steps on to the person. If `workspace_search` is not among the tools, Tisty is
older than 1.51.1: work with the tools it lists, and updating Tisty brings the
15-tool surface.

Since Tisty 1.59 `workspace_resume` and `workspace_help` are the names of what
was `workspace_catch_up` and `workspace_guide`. The old names still answer, and
point to the new ones, until Tisty 1.62; with an older Tisty, use the old names.

If every call is refused, the person closed Tisty's door to assistants: they
open it again in Settings › Agents (Assistants before Tisty 1.50), or with «Let
it in» when Tisty says this assistant tried to come in.

To look things up, `workspace_search` finds and lists without opening full
bodies: words in `query` search open and archived tasks and documents, and
`part_of` groups a project's open parts. `workspace_read` opens one `task` or
`doc` (from `workspace_search`): use `view: "card"` for its outline and what
cites it, `view: "links"` for neighbours, `view: "marks"` for highlights,
`view: "table"` for tables, `view: "versions"` for earlier versions, or ask one
`section` at a time. Sent the `print` the last read gave, it says only that
nothing changed. Since Tisty 1.56 a task kept in layers comes as its index:
its state, its steps each with a `ref`, its open pull requests and issues, and
what is up next. `ref` opens one step or record, `view: "trail"` its history
and `full` all of it. Read the index first and ask `full` only when the whole
task is needed (Tisty 1.57).
Since Tisty 1.58 a note reads up to 4,000 characters, there is no longer a cap
of 500 documents, and one source written two ways counts once.

## What it may do

It can file tasks with steps and dates, set reminders, write documents and
correct them passage by passage, change their tables by rows and columns, draw
diagrams in Mermaid, file them into folders, attach files, jot and sort ideas on
the Ideas sheet and search open and archived work. It can also discard a step
with why, mark one important, and record a task's pull requests, issues and
branches with `task_note`. It never closes or deletes anything: it says a task
is done and the person confirms it in the app.

Since Tisty 1.58, `task_resolve` takes `outcome: "reopen"`, with why, on a task
closed as done: it asks to reopen it when the work failed or was closed too
soon; other work, however alike, is a new task. It waits as a question, and the
task stays closed until the person chooses in the app to reopen it or keep it
closed. Only the session leading a task ticks its steps and resolves it; others
leave notes on their step. If a power cut leaves the last change half written,
the server sets that line aside and goes on, and its next answer says so in one
line.

More in the [documentation](https://www.tisty.app/docs/agents-and-mcp/).
