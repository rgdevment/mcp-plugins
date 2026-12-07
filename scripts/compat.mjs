// The plugin's docs and Cline's guide name Tisty tools and prompts; this asks a real Tisty server that they still exist and tools take the arguments named.
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { connectMcp } from "./mcp-client.mjs";

export const MINIMUM_TISTY = "1.52.0";

export const NAMED_TOOLS = {
  workspace_guide: ["kind", "topic"],
  workspace_catch_up: ["since"],
  workspace_read: ["task", "doc", "view", "section", "print", "version", "links"],
  workspace_search: ["query", "doc", "part_of", "folder", "list", "mode"],
  task_create: ["for", "title", "steps", "parts"],
  task_edit_steps: ["action", "task", "steps", "state", "to_person"],
  task_note: ["action", "task", "body"],
  task_resolve: ["task", "outcome", "body", "branch", "pr"],
  doc_create: ["body", "folder"],
  doc_edit: ["doc", "mode", "content", "print", "person_asked"],
  doc_annotate: ["action", "docs", "reason", "instead", "summary", "notes"],
};

export const PROMPTS = ["tidy"];

const parts = (text) => text.split(/[.-]/).slice(0, 3).map(Number);

const older = (a, b) => {
  const [x, y] = [parts(a), parts(b)];
  for (let at = 0; at < 3; at++) if (x[at] !== y[at]) return x[at] < y[at];
  return false;
};

export function verifySurface({ serverInfo, tools = [], prompts = [] }) {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const missing = Object.keys(NAMED_TOOLS).filter((name) => !byName.has(name));
  if (missing.length) {
    throw new Error(`the plugin's docs name tools this Tisty no longer has: ${missing.join(", ")}`);
  }
  const missingArguments = Object.entries(NAMED_TOOLS).flatMap(([name, args]) => {
    const properties = byName.get(name).inputSchema?.properties ?? {};
    return args.filter((arg) => !(arg in properties)).map((arg) => `${name}.${arg}`);
  });
  if (missingArguments.length) {
    throw new Error(`the plugin's docs name arguments this Tisty does not take: ${missingArguments.join(", ")}`);
  }

  const promptNames = new Set(prompts.map((prompt) => prompt.name));
  const missingPrompts = PROMPTS.filter((name) => !promptNames.has(name));
  if (missingPrompts.length) {
    throw new Error(`the plugin's docs name prompts this Tisty no longer offers: ${missingPrompts.join(", ")}`);
  }

  const version = serverInfo?.version ?? "";
  if (!/^\d+\.\d+\.\d+/.test(version) || older(version, MINIMUM_TISTY)) {
    throw new Error(
      `Tisty ${version || "of no version"} writes no skills for Claude Code while the plugin is installed; the plugin needs Tisty ${MINIMUM_TISTY}`,
    );
  }

  return `${serverInfo?.name} ${version}: ${byName.size} tools and ${promptNames.size} prompts, all the named ones present`;
}

export async function checkCompat(tisty, options = {}) {
  // A profile of its own, so the check never reaches anybody's real data.
  const client = connectMcp(tisty, ["mcp"], {
    ...options,
    env: { ...process.env, TISTY_PROFILE: "plugin-compat", ...options.env },
  });
  try {
    const hello = await client.initialize({
      clientInfo: { name: "mcp-plugins-compat", version: "1" },
    });
    const { tools = [] } = await client.request("tools/list");
    const { prompts = [] } = await client.request("prompts/list");
    return verifySurface({ serverInfo: hello.serverInfo, tools, prompts });
  } finally {
    await client.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [tisty] = process.argv.slice(2);
  if (!tisty) {
    console.error("usage: node scripts/compat.mjs <path-to-tisty>");
    process.exit(2);
  }
  try {
    console.log(await checkCompat(tisty));
  } catch (why) {
    console.error(`::error::${why.message}`);
    process.exit(1);
  }
}
