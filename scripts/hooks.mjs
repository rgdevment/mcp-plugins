import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

export const TARGETS = {
  "claude-plugin": "plugins/tisty/hooks/hooks.json",
  "gemini-extension": "hooks/hooks.json",
  "cursor-plugin": "plugins/tisty/hooks/cursor.json",
};

function ran(tisty, args, run) {
  const out = run(tisty, args, {
    encoding: "utf8",
    env: { ...process.env, LANG: "C.UTF-8", TISTY_PROFILE: "plugin-compat" },
  });
  if (out.error) throw new Error(`${tisty} could not start: ${out.error.message}`);
  if (out.status !== 0) {
    const how = out.signal ?? `exit ${out.status}`;
    throw new Error(`\`tisty ${args.join(" ")}\` ended with ${how}: ${out.stderr.trim()}`);
  }
  return out.stdout;
}

export function offered(tisty, run = spawnSync) {
  return /^[ \t]+hooks[ \t]/m.test(ran(tisty, ["--help"], run));
}

export function printed(tisty, target, run = spawnSync) {
  const said = ran(tisty, ["hooks", target], run);
  try {
    return JSON.parse(said);
  } catch {
    throw new Error(`\`tisty hooks ${target}\` printed something that is not JSON: ${said.slice(0, 200)}`);
  }
}

const read = (at) => JSON.parse(readFileSync(at, "utf8"));

export function drift(tisty, root = ROOT, run = spawnSync) {
  const problems = [];
  for (const [target, file] of Object.entries(TARGETS)) {
    if (!isDeepStrictEqual(read(join(root, file)).hooks, printed(tisty, target, run))) {
      problems.push(`${file} holds other hooks than \`tisty hooks ${target}\` prints; run node scripts/hooks.mjs <tisty> --write`);
    }
  }
  return problems;
}

export function write(tisty, root = ROOT, run = spawnSync) {
  for (const [target, file] of Object.entries(TARGETS)) {
    const at = join(root, file);
    const doc = read(at);
    doc.hooks = printed(tisty, target, run);
    writeFileSync(at, `${JSON.stringify(doc, null, 2)}\n`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [tisty, mode] = process.argv.slice(2);
  if (!tisty || (mode !== undefined && mode !== "--write")) {
    console.error("usage: node scripts/hooks.mjs <path-to-tisty> [--write]");
    process.exit(2);
  }
  try {
    if (!offered(tisty)) {
      if (mode) throw new Error("this Tisty has no `tisty hooks`, so there is nothing to write the plugin's hooks from");
      console.log("::notice::this Tisty has no `tisty hooks` yet, so the plugin's hooks were not compared");
      process.exit(0);
    }
    if (mode) {
      write(tisty);
      process.exit(0);
    }
    const problems = drift(tisty);
    for (const one of problems) console.error(`::error::${one}`);
    process.exit(problems.length ? 1 : 0);
  } catch (why) {
    console.error(`::error::${why.message}`);
    process.exit(1);
  }
}
