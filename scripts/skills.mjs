import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FOLDER = "plugins/tisty/skills";

export const MINIMUM_TISTY = "1.52.0";
export const AT_MOST = 1024;

const MISSING = `If Tisty's tools are missing, say so and leave no file in their
place: call \`install_tisty\` if offered and pass on what it says, or point to
<https://www.tisty.app/docs/installation/>. If every call is refused, the
person opens Tisty's door again in Settings › Agents.`;

export const SKILLS = [
  {
    name: "tisty",
    topic: "plan",
    heading: "## Plan",
    title: "Tisty",
    description:
      "Use when work of several steps starts, when something to read later is written — a plan, a brief, a document, a decision — when the person jots an idea, or mentions Tisty. Examples: \"plan this\", \"keep this recipe\", «planifica esto», «empecemos con…», «guarda esta receta», «anota esta idea».",
    body: `Tisty keeps the person's tasks and documents. Before planning work, call
\`workspace_guide\` with \`kind: "rules"\` and \`topic: "plan"\`, and follow it;
for a document, \`topic: "documents"\`; for an idea, \`topic: "ideas"\`. What
is read later goes in Tisty, never in a loose file.`,
    missing: MISSING,
  },
  {
    name: "tisty-catch-up",
    topic: "catch-up",
    heading: "## Catch up",
    title: "Tisty catch-up",
    description:
      "Use when the person asks where things stand: where they left off, what is pending, late or closed. Examples: \"where were we?\", \"what's on today?\", \"what did I close?\", «¿en qué estábamos?», «¿qué tengo hoy?», «¿qué quedó atrasado?».",
    body: `Call \`workspace_guide\` with \`kind: "rules"\` and \`topic: "catch-up"\`,
and follow it. It only reads: change nothing until the person picks a task.`,
    missing: `If Tisty's tools are missing, say that Tisty is not connected to this
agent, and do not answer from memory.`,
  },
  {
    name: "tisty-handoff",
    topic: "handoff",
    heading: "## Hand off",
    title: "Tisty handoff",
    description:
      "Use when the person asks to leave work ready for another session or agent, and before you stop or compact a long session. Examples: \"leave it ready\", \"hand this over\", «déjalo listo», «pásaselo a otra sesión».",
    body: `Call \`workspace_guide\` with \`kind: "rules"\` and \`topic: "handoff"\`,
and follow it. What the next session needs goes in a Tisty task, never in a
loose file nor only in the chat.`,
    missing: `If Tisty's tools are missing, say so to the person and leave no file
with the handoff in their place.`,
  },
];

export function rendered(skill) {
  return `---
name: ${skill.name}
description: '${skill.description.replaceAll("'", "''")}'
---

# ${skill.title}

${skill.body}

${skill.missing}

The recipe comes with Tisty ${MINIMUM_TISTY}; an older Tisty answers with its
general rules instead, and updating it brings the recipe.
`;
}

const fileOf = (skill) => join(FOLDER, skill.name, "SKILL.md");

export function drift(root = ROOT) {
  const problems = [];
  for (const skill of SKILLS) {
    const said = rendered(skill);
    const bytes = Buffer.byteLength(said, "utf8");
    if (bytes > AT_MOST) problems.push(`${skill.name} is ${bytes} bytes, past ${AT_MOST}`);
    let kept = "";
    try {
      kept = readFileSync(join(root, fileOf(skill)), "utf8");
    } catch {
      kept = "";
    }
    if (kept !== said) {
      const how = kept ? "differs from its row in scripts/skills.mjs" : "is missing";
      problems.push(`${fileOf(skill)} ${how}; run node scripts/skills.mjs --write`);
    }
  }
  return problems;
}

export function write(root = ROOT) {
  for (const skill of SKILLS) {
    const at = join(root, fileOf(skill));
    mkdirSync(join(at, ".."), { recursive: true });
    writeFileSync(at, rendered(skill));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes("--write")) {
    write();
  } else {
    const problems = drift();
    for (const one of problems) console.error(`::error::${one}`);
    if (problems.length) process.exit(1);
    console.log(`${SKILLS.length} skills match their rows`);
  }
}
