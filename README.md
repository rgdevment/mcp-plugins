# mcp-plugins

[![M8ven Score](https://m8ven.ai/badge/mcp/rgdevment-mcp-plugins-2laaew?v=06dbce625c1e078795aefb9f9b4894b7&variant=verified)](https://m8ven.ai/mcp/rgdevment-mcp-plugins-2laaew?s=readme)

Plugins that connect assistants to apps by
[rgment-dev](https://github.com/rgment-dev). Each plugin brings an app's MCP
server; the app itself writes the skills that teach the assistant how to work
with it. The apps run on your own computer; the plugins only tell your
assistant how to reach them.

## Install

**Claude Code**, in one step:

```console
/plugin install tisty --marketplace rgment-dev/mcp-plugins
```

Or add the marketplace first and install from it:

```console
/plugin marketplace add rgment-dev/mcp-plugins
/plugin install tisty@rgdevment
```

**Gemini CLI**:

```console
gemini extensions install https://github.com/rgment-dev/mcp-plugins
```

**Cursor**: install from the [Cursor
Directory](https://cursor.directory/plugins), or add this repository as a plugin
source in Cursor's settings.

## Plugins

### Tisty

<img src="plugins/tisty/assets/logo.png" width="96" height="96" alt="Tisty"/>

**Shared working memory for you and your AI agent: notes, documents and tasks
in local Markdown.** You see the whole; your agent, every detail. Your agent
forgets everything when the session ends; Tisty keeps it. Tasks with steps and a
dated journal, and documents one per subject, for Windows and macOS. Ideas
caught on the fly wait as sticky notes on the Ideas sheet, to become a task or
go into a document later. No account, no subscription, no ads, no server.
It works without an agent too, the traditional way: your notes, documents and
tasks, by hand and at your own pace. With the plugin, your assistant picks up
where it left off by asking what moved since last time, reads a long document by
its outline and one section instead of the whole file, files tasks with steps
and dates, sets reminders, writes and edits documents passage by passage, files
them into folders, jots and sorts ideas with you and searches open and archived
work. It never closes or deletes anything: it says a task is done and you
confirm it.

**Your agents' work, in the open.** Through Tisty, an agent plans in
documents and works in tasks: it writes the plan, what it found and what it
decided as Markdown, breaks the work into tasks with steps and ticks them off as
it goes. Nothing stays buried in a chat: every stage lands in Tisty, on your
computer, where you can follow it as it happens and audit it later. When it says
a task is done, you are the one who closes it.

![No more blank chats, open the MCP door: Settings › Agents in Tisty connects the assistants on this computer through MCP, so your agent asks where were we? and opens the task it was on](docs/tisty-agent.png)

**Requires the Tisty app and Node.js.** A small launcher finds the Tisty
installed on your computer and starts its own MCP server, so the server always
matches the app and your data. Without Tisty, it tells your assistant how to
install it. Other assistants, such as GitHub Copilot in VS Code, take the same
launcher from npm: `npx -y tisty-mcp`. More in the [plugin's readme](plugins/tisty/README.md).

| Install Tisty | |
| --- | --- |
| Windows | [Microsoft Store](https://apps.microsoft.com/detail/9PGVWXD8X93N) or `winget install rgdevment.Tisty` |
| macOS | `brew tap rgment-dev/tap && brew trust rgment-dev/tap && brew install --cask rgment-dev/tap/tisty` |
| Every way | [Installation guide](https://www.tisty.app/docs/installation/) |

If your assistant does not see Tisty's tools, restart it after installing Tisty.
Connect Tisty either with this plugin or from Tisty's Settings › Agents, not
both, so the assistant does not run Tisty's server twice.

| Learn more | |
| --- | --- |
| Website | <https://www.tisty.app/> |
| Documentation | <https://www.tisty.app/docs/> |
| Agents and MCP | <https://www.tisty.app/docs/agents-and-mcp/> |
| What an assistant may do | <https://www.tisty.app/docs/mcp-permissions/> |
| MCP tools | <https://www.tisty.app/docs/mcp-tools/> |
| Writing in Tisty | <https://markdown.tisty.app> |
| Privacy | <https://www.tisty.app/privacy/> |
| Official MCP Registry | [`io.github.rgdevment/tisty`](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.rgdevment%2Ftisty/versions/latest) |
| Source | <https://github.com/rgment-dev/Tisty> |
| Issues | <https://github.com/rgment-dev/Tisty/issues> |

## Layout

```text
.claude-plugin/marketplace.json   Claude Code marketplace
.cursor-plugin/marketplace.json   Cursor marketplace
gemini-extension.json             Gemini CLI extension (the Tisty plugin)
plugins/<app>/                    one folder per plugin, with each host's manifest,
                                  its MCP config and its launcher
test/                             tests for the launchers
listings/                         manifests some directories publish from
```

## Licence

[Apache-2.0](LICENSE). Each app keeps its own licence: Tisty is AGPL-3.0. Report
a problem with an app in that app's own issues.
