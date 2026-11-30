import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { AT_MOST, SKILLS, drift, rendered, write } from "../scripts/skills.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SCRIPT = join(ROOT, "scripts", "skills.mjs");
const FOLDER = "plugins/tisty/skills";

const fileOf = (skill) => join(FOLDER, skill.name, "SKILL.md");

function copy() {
  const root = mkdtempSync(join(tmpdir(), "skills-"));
  for (const skill of SKILLS) {
    mkdirSync(dirname(join(root, fileOf(skill))), { recursive: true });
    cpSync(join(ROOT, fileOf(skill)), join(root, fileOf(skill)));
  }
  return root;
}

function tisty_tools() {
  const source = readFileSync(join(ROOT, "scripts", "compat.mjs"), "utf8");
  const block = source.match(/const NAMED_V2 = \{([\s\S]*?)\n\};/)[1];
  return [...block.matchAll(/^\s*(\w+):/gm)].map((match) => match[1]);
}

function frontMatter(text) {
  const match = text.match(/^---\nname: (.*)\ndescription: (.*)\n---\n/);
  assert.ok(match, "the text opens with front matter");
  return { name: match[1], description: match[2], rest: text.slice(match[0].length) };
}

test("every skill renders at or under the byte limit", () => {
  for (const skill of SKILLS) {
    assert.ok(Buffer.byteLength(rendered(skill), "utf8") <= AT_MOST, skill.name);
  }
});

test("names are unique and start with tisty", () => {
  const names = SKILLS.map((skill) => skill.name);
  assert.equal(new Set(names).size, names.length);
  for (const name of names) assert.ok(name.startsWith("tisty"), name);
});

test("front matter carries the row's name and description", () => {
  for (const skill of SKILLS) {
    const front = frontMatter(rendered(skill));
    assert.equal(front.name, skill.name);
    assert.match(front.description, /^'.*'$/);
    const parsed = front.description.slice(1, -1).replaceAll("''", "'");
    assert.equal(parsed, skill.description);
    assert.ok(!front.description.includes("\\"), skill.name);
  }
});

test("each body names workspace_guide and its topic and no other Tisty tool", () => {
  const others = tisty_tools().filter((name) => name !== "workspace_guide");
  assert.ok(others.length > 0);
  for (const skill of SKILLS) {
    const body = frontMatter(rendered(skill)).rest;
    assert.ok(body.includes("workspace_guide"), skill.name);
    assert.ok(body.includes(`topic: "${skill.topic}"`), skill.name);
    for (const name of others) assert.ok(!body.includes(name), `${skill.name} names ${name}`);
    const named = [...body.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((match) => match[1]);
    for (const name of named) assert.ok(["workspace_guide", "install_tisty"].includes(name), `${skill.name} names ${name}`);
  }
});

test("each description carries a Spanish example", () => {
  for (const skill of SKILLS) assert.match(skill.description, /«[^»]+»/, skill.name);
});

test("there is no drift on the repo as it is", () => {
  assert.deepEqual(drift(ROOT), []);
});

test("a changed byte is drift naming that file", () => {
  const root = copy();
  const skill = SKILLS[1];
  const at = join(root, fileOf(skill));
  writeFileSync(at, readFileSync(at, "utf8").replace("Tisty", "Tistx"));
  const problems = drift(root);
  assert.equal(problems.length, 1);
  assert.ok(problems[0].includes(fileOf(skill)));
  rmSync(root, { recursive: true, force: true });
});

test("a deleted file is drift naming that file", () => {
  const root = copy();
  const skill = SKILLS[2];
  rmSync(join(root, fileOf(skill)));
  const problems = drift(root);
  assert.equal(problems.length, 1);
  assert.ok(problems[0].includes(fileOf(skill)));
  assert.ok(problems[0].includes("is missing"));
  rmSync(root, { recursive: true, force: true });
});

test("write brings the files back to no drift", () => {
  const root = copy();
  const first = join(root, fileOf(SKILLS[0]));
  writeFileSync(first, "changed");
  rmSync(join(root, fileOf(SKILLS[2])));
  assert.ok(drift(root).length > 0);
  write(root);
  assert.deepEqual(drift(root), []);
  assert.ok(existsSync(join(root, fileOf(SKILLS[2]))));
  rmSync(root, { recursive: true, force: true });
});

test("the command line exits 0 on the repo", () => {
  const run = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
});
