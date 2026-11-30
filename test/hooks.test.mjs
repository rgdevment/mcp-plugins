import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { TARGETS, drift, offered, printed, write } from "../scripts/hooks.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SCRIPT = join(ROOT, "scripts", "hooks.mjs");
const HELP_WITH = "Usage: tisty\n\nCommands:\n  mcp    serve\n  hooks  print the hooks\n";
const HELP_WITHOUT = "Usage: tisty\n\nCommands:\n  mcp    serve\n  hook   run one hook\n";

const read = (at) => JSON.parse(readFileSync(at, "utf8"));
const ok = (stdout) => ({ status: 0, stdout, stderr: "" });

function copy() {
  const root = mkdtempSync(join(tmpdir(), "hooks-"));
  for (const file of Object.values(TARGETS)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    cpSync(join(ROOT, file), join(root, file));
  }
  return root;
}

function printing(root, changes = {}) {
  return (_tisty, args) => {
    const target = args[1];
    const hooks = changes[target] ?? read(join(root, TARGETS[target])).hooks;
    return ok(JSON.stringify(hooks));
  };
}

function reorder(value) {
  if (Array.isArray(value)) return value.map(reorder);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).reverse().map(([key, one]) => [key, reorder(one)]));
  }
  return value;
}

test("a help with an indented hooks line offers hooks", () => {
  assert.equal(offered("tisty", () => ok(HELP_WITH)), true);
});

test("a help with only the hook line does not offer hooks", () => {
  assert.equal(offered("tisty", () => ok(HELP_WITHOUT)), false);
});

test("offered asks the help of the given tisty", () => {
  const calls = [];
  offered("/bin/tisty", (tisty, args) => {
    calls.push([tisty, args]);
    return ok(HELP_WITH);
  });
  assert.deepEqual(calls, [["/bin/tisty", ["--help"]]]);
});

test("printed parses what tisty prints for a target", () => {
  const run = (_tisty, args) => {
    assert.deepEqual(args, ["hooks", "claude-plugin"]);
    return ok('{"Stop":[]}');
  };
  assert.deepEqual(printed("tisty", "claude-plugin", run), { Stop: [] });
});

test("there is no drift when the files hold what tisty prints, whatever the key order", () => {
  const root = copy();
  const run = (_tisty, args) => {
    const hooks = read(join(root, TARGETS[args[1]])).hooks;
    return ok(JSON.stringify(reorder(hooks)));
  };
  assert.deepEqual(drift("tisty", root, run), []);
});

test("a matcher that differs is one problem naming its file", () => {
  const root = copy();
  const hooks = read(join(root, TARGETS["claude-plugin"])).hooks;
  hooks.PostToolUse[0].matcher = "something else";
  const problems = drift("tisty", root, printing(root, { "claude-plugin": hooks }));
  assert.equal(problems.length, 1);
  assert.ok(problems[0].startsWith(TARGETS["claude-plugin"]));
  assert.ok(problems[0].includes("tisty hooks claude-plugin"));
});

test("a tisty that ends with a non-zero exit throws naming the command", () => {
  const run = () => ({ status: 3, stdout: "", stderr: "broken\n" });
  assert.throws(
    () => printed("tisty", "gemini-extension", run),
    (why) => why.message.includes("tisty hooks gemini-extension") && why.message.includes("exit 3") && why.message.includes("broken"),
  );
});

test("a tisty ended by a signal throws naming the signal", () => {
  const run = () => ({ status: null, signal: "SIGKILL", stdout: "", stderr: "" });
  assert.throws(() => offered("tisty", run), /SIGKILL/);
});

test("output that is not JSON throws naming the command", () => {
  assert.throws(() => printed("tisty", "claude-plugin", () => ok("not json")), /tisty hooks claude-plugin.*not JSON/);
});

test("a tisty that cannot start throws", () => {
  const run = () => ({ error: new Error("ENOENT"), status: null, stdout: "", stderr: "" });
  assert.throws(() => offered("/nowhere/tisty", run), /\/nowhere\/tisty could not start: ENOENT/);
});

test("write replaces hooks and keeps description and the other keys", () => {
  const root = copy();
  const file = join(root, TARGETS["claude-plugin"]);
  const before = read(file);
  before.extra = { kept: true };
  writeFileSync(file, JSON.stringify(before));
  const replaced = { Stop: [{ hooks: [{ type: "command", command: "x" }] }] };
  write("tisty", root, (_tisty, args) => ok(JSON.stringify(args[1] === "claude-plugin" ? replaced : { Other: [] })));
  const after = read(file);
  assert.deepEqual(after.hooks, replaced);
  assert.equal(after.description, before.description);
  assert.deepEqual(after.extra, { kept: true });
  assert.deepEqual(read(join(root, TARGETS["gemini-extension"])).hooks, { Other: [] });
  assert.ok(readFileSync(file, "utf8").endsWith("}\n"));
});

test("write then drift finds nothing", () => {
  const root = copy();
  const run = (_tisty, args) => ok(JSON.stringify({ [args[1]]: [] }));
  write("tisty", root, run);
  assert.deepEqual(drift("tisty", root, run), []);
});

function fakeTisty({ help, hooks }) {
  const dir = mkdtempSync(join(tmpdir(), "fake-tisty-"));
  const at = join(dir, "tisty");
  const body = [
    "#!/usr/bin/env node",
    `const help = ${JSON.stringify(help)};`,
    `const hooks = ${JSON.stringify(hooks)};`,
    "const args = process.argv.slice(2);",
    "if (args[0] === '--help') process.stdout.write(help);",
    "else if (args[0] === 'hooks') process.stdout.write(JSON.stringify(hooks[args[1]] ?? {}));",
    "else process.exit(2);",
    "",
  ].join("\n");
  writeFileSync(at, body);
  chmodSync(at, 0o755);
  return at;
}

const script = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
const skip = { skip: process.platform === "win32" };

test("a tisty without hooks in its help is noticed and not compared", skip, () => {
  const out = script(fakeTisty({ help: HELP_WITHOUT, hooks: {} }));
  assert.equal(out.status, 0);
  assert.ok(out.stdout.includes("::notice::"));
});

test("a tisty without hooks in its help makes --write an error", skip, () => {
  const out = script(fakeTisty({ help: HELP_WITHOUT, hooks: {} }), "--write");
  assert.equal(out.status, 1);
  assert.ok(out.stderr.includes("::error::"));
});

test("a tisty that prints other hooks is an error naming the file", skip, () => {
  const out = script(fakeTisty({ help: HELP_WITH, hooks: {} }));
  assert.equal(out.status, 1);
  assert.ok(out.stderr.includes("::error::"));
  assert.ok(out.stderr.includes(TARGETS["claude-plugin"]));
});

test("a tisty that prints the hooks of the files passes", skip, () => {
  const hooks = Object.fromEntries(Object.entries(TARGETS).map(([target, file]) => [target, read(join(ROOT, file)).hooks]));
  const out = script(fakeTisty({ help: HELP_WITH, hooks }));
  assert.equal(out.status, 0);
  assert.equal(out.stderr, "");
});

test("no tisty given is a usage error", () => {
  const out = script();
  assert.equal(out.status, 2);
  assert.ok(out.stderr.includes("usage"));
});
