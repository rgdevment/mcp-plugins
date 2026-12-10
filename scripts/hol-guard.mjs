// HOL Guard ships a profile with how it treats each Tisty tool; this keeps the copy here in step with the tools LobeHub's manifest lists.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

export const PROFILE = "listings/hol-guard/mcp.tisty.json";
export const SURFACE = "listings/lobehub/tisty/lhm.plugin.json";
export const OTHER = "other";
export const STATES = ["inherit", "review", "block"];
const USAGE = "usage: node scripts/hol-guard.mjs --check | --sync | --compare <profile.json>";

// MCP presumes a tool destructive unless it says otherwise, so a tool without hints is blocked.
export function stateForNewTool(tool) {
  const hints = tool.annotations ?? {};
  const harmless = hints.destructiveHint === false || (hints.readOnlyHint === true && hints.destructiveHint !== true);
  return harmless ? "review" : "block";
}

export function verifyProfile(profile, tools) {
  const entries = Array.isArray(profile?.tools) ? profile.tools : [];
  if (!entries.length) return ["the profile has no tools"];
  const problems = [];

  const listed = new Set();
  for (const entry of entries) {
    if (listed.has(entry.name)) problems.push(`${entry.name} is listed twice`);
    listed.add(entry.name);
    if (!STATES.includes(entry.state)) {
      problems.push(`${entry.name} has state «${entry.state}», not one of ${STATES.join(", ")}`);
    }
  }

  const other = entries.find((entry) => entry.name === OTHER);
  if (!other) problems.push(`${OTHER} is missing, so a new tool would fall to Guard's default`);
  else if (other.state === "inherit") problems.push(`${OTHER} is inherit, so a new tool would run unreviewed`);

  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  for (const tool of tools) {
    if (tool.name === OTHER) problems.push(`the server has a tool named ${OTHER}, which the profile cannot tell apart`);
    else if (!listed.has(tool.name)) {
      problems.push(`${tool.name} is a tool the profile does not name: run node scripts/hol-guard.mjs --sync`);
    }
  }
  for (const entry of entries) {
    if (entry.name === OTHER) continue;
    const tool = byName.get(entry.name);
    if (!tool) {
      problems.push(`${entry.name} is no longer a tool of the server: run node scripts/hol-guard.mjs --sync`);
      continue;
    }
    const hints = tool.annotations ?? {};
    if (entry.state === "inherit" && !(hints.readOnlyHint === true && hints.destructiveHint === false)) {
      problems.push(`${entry.name} is inherit but does not declare readOnlyHint: true and destructiveHint: false`);
    }
  }
  return problems;
}

export function nextMinor(version) {
  const match = /^(\d+)\.(\d+)\.\d+$/.exec(version ?? "");
  if (!match) throw new Error(`the profile's version «${version}» is not major.minor.patch`);
  return `${match[1]}.${Number(match[2]) + 1}.0`;
}

export function syncProfile(profile, tools) {
  const names = new Set(tools.map((tool) => tool.name));
  const known = new Set(profile.tools.map((entry) => entry.name));
  const named = profile.tools.filter((entry) => entry.name !== OTHER);
  const kept = named.filter((entry) => names.has(entry.name));
  const removed = named.filter((entry) => !names.has(entry.name)).map((entry) => entry.name);
  const added = tools
    .filter((tool) => tool.name !== OTHER && !known.has(tool.name))
    .map((tool) => ({ name: tool.name, state: stateForNewTool(tool) }));
  const other = profile.tools.filter((entry) => entry.name === OTHER);
  const changed = added.length > 0 || removed.length > 0;
  const version = changed ? nextMinor(profile.version) : profile.version;
  return { profile: { ...profile, version, tools: [...kept, ...added, ...other] }, added, removed };
}

export function normalize(profile) {
  const sortKeys = (value) => {
    if (Array.isArray(value)) return value.map(sortKeys);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
    }
    return value;
  };
  const tools = Array.isArray(profile?.tools)
    ? [...profile.tools].sort((a, b) => String(a.name).localeCompare(String(b.name)))
    : profile?.tools;
  return sortKeys({ ...profile, tools });
}

export function sameProfile(a, b) {
  return isDeepStrictEqual(normalize(a), normalize(b));
}

// HOL Guard keeps one line per tool, so a synced profile diffs against it line by line.
export function format(profile) {
  const line = (entry) =>
    `    { ${Object.entries(entry).map(([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(", ")} }`;
  const placeholder = "\u0000tools\u0000";
  const text = JSON.stringify({ ...profile, tools: placeholder }, null, 2);
  return `${text.replace(JSON.stringify(placeholder), () => `[\n${profile.tools.map(line).join(",\n")}\n  ]`)}\n`;
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

export function run(argv, { profilePath = PROFILE, surfacePath = SURFACE, log = console.log } = {}) {
  const [mode, file, extra] = argv;
  if (mode === "--compare") {
    if (!file || extra !== undefined) return { code: 2, error: USAGE };
    const same = sameProfile(readJson(profilePath), readJson(file));
    log(same ? `${file} says what ${profilePath} says` : `${file} differs from ${profilePath}`);
    return { code: same ? 0 : 3 };
  }
  if ((mode !== "--check" && mode !== "--sync") || file !== undefined) return { code: 2, error: USAGE };

  const profile = readJson(profilePath);
  const tools = readJson(surfacePath).tools ?? [];
  if (mode === "--sync") {
    const { profile: next, added, removed } = syncProfile(profile, tools);
    if (!added.length && !removed.length) {
      log(`${profilePath}: names all ${tools.length} tools already`);
      return { code: 0, changed: false };
    }
    writeFileSync(profilePath, format(next));
    for (const entry of added) log(`${profilePath}: added ${entry.name} as ${entry.state}`);
    for (const name of removed) log(`${profilePath}: dropped ${name}`);
    return { code: 0, changed: true, added, removed };
  }

  const problems = verifyProfile(profile, tools);
  if (problems.length) {
    return { code: 1, error: problems.map((why) => `::error file=${profilePath}::${why}`).join("\n") };
  }
  log(`${profilePath}: ${tools.length} tools, each with a state its hints allow`);
  return { code: 0 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { code, error } = run(process.argv.slice(2));
    if (error) console.error(error);
    process.exit(code);
  } catch (why) {
    console.error(`::error::${why.message}`);
    process.exit(1);
  }
}
