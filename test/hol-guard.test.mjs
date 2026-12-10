import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { format, nextMinor, normalize, run, sameProfile, stateForNewTool, syncProfile, verifyProfile } from "../scripts/hol-guard.mjs";

const REAL_PROFILE = fileURLToPath(new URL("../listings/hol-guard/mcp.tisty.json", import.meta.url));
const REAL_SURFACE = fileURLToPath(new URL("../listings/lobehub/tisty/lhm.plugin.json", import.meta.url));

const readOnly = (name) => ({ name, annotations: { readOnlyHint: true, destructiveHint: false } });
const writer = (name) => ({ name, annotations: { readOnlyHint: false, destructiveHint: false } });
const destructive = (name) => ({ name, annotations: { readOnlyHint: false, destructiveHint: true } });
const bare = (name) => ({ name });

function makeProfile(tools, overrides = {}) {
  return { id: "mcp.test", version: "1.0.0", name: "Test", tools, ...overrides };
}

function withTemp(profile, surface, fn) {
  const dir = mkdtempSync(join(tmpdir(), "hol-guard-test-"));
  const profilePath = join(dir, "profile.json");
  const surfacePath = join(dir, "surface.json");
  writeFileSync(profilePath, format(profile));
  writeFileSync(surfacePath, JSON.stringify(surface));
  const lines = [];
  try {
    return fn({ dir, profilePath, surfacePath, log: (line) => lines.push(line), lines });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("stateForNewTool blocks what may destroy and reviews what says it will not", () => {
  assert.equal(stateForNewTool(destructive("a")), "block");
  assert.equal(stateForNewTool(bare("a")), "block");
  assert.equal(stateForNewTool({ name: "a", annotations: { readOnlyHint: false } }), "block");
  assert.equal(stateForNewTool({ name: "a", annotations: { readOnlyHint: true, destructiveHint: true } }), "block");
  assert.equal(stateForNewTool(writer("a")), "review");
  assert.equal(stateForNewTool(readOnly("a")), "review");
  assert.equal(stateForNewTool({ name: "a", annotations: { readOnlyHint: true } }), "review");
});

test("format keeps dollar signs in values as they are", () => {
  const profile = { id: "x", tools: [{ name: "a$'b$&", state: "review" }] };
  assert.deepEqual(JSON.parse(format(profile)), profile);
});

test("verifyProfile passes the real profile against the real surface", () => {
  const profile = JSON.parse(readFileSync(REAL_PROFILE, "utf8"));
  const surface = JSON.parse(readFileSync(REAL_SURFACE, "utf8"));
  assert.deepEqual(verifyProfile(profile, surface.tools), []);
});

test("verifyProfile accepts a consistent profile", () => {
  const profile = makeProfile([
    { name: "read", state: "inherit" },
    { name: "write", state: "review" },
    { name: "other", state: "review" },
  ]);
  assert.deepEqual(verifyProfile(profile, [readOnly("read"), writer("write")]), []);
});

test("verifyProfile reports an uncatalogued tool", () => {
  const profile = makeProfile([{ name: "other", state: "review" }]);
  const problems = verifyProfile(profile, [writer("fresh")]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /fresh is a tool the profile does not name/);
});

test("verifyProfile reports a stale tool", () => {
  const profile = makeProfile([
    { name: "gone", state: "review" },
    { name: "other", state: "review" },
  ]);
  const problems = verifyProfile(profile, []);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /gone is no longer a tool/);
});

test("verifyProfile reports duplicates and bad states", () => {
  const profile = makeProfile([
    { name: "a", state: "review" },
    { name: "a", state: "review" },
    { name: "b", state: "allow" },
    { name: "other", state: "review" },
  ]);
  const problems = verifyProfile(profile, [writer("a"), writer("b")]);
  assert.ok(problems.some((why) => /a is listed twice/.test(why)));
  assert.ok(problems.some((why) => /b has state «allow»/.test(why)));
});

test("verifyProfile requires other and rejects it as inherit", () => {
  const missing = verifyProfile(makeProfile([{ name: "a", state: "review" }]), [writer("a")]);
  assert.equal(missing.length, 1);
  assert.match(missing[0], /other is missing/);

  const inherit = verifyProfile(
    makeProfile([
      { name: "a", state: "review" },
      { name: "other", state: "inherit" },
    ]),
    [writer("a")],
  );
  assert.equal(inherit.length, 1);
  assert.match(inherit[0], /other is inherit/);
});

test("verifyProfile rejects inherit without the read-only hints", () => {
  const profile = makeProfile([
    { name: "a", state: "inherit" },
    { name: "b", state: "inherit" },
    { name: "c", state: "inherit" },
    { name: "other", state: "review" },
  ]);
  const problems = verifyProfile(profile, [writer("a"), bare("b"), { name: "c", annotations: { readOnlyHint: true } }]);
  assert.equal(problems.length, 3);
  for (const name of ["a", "b", "c"]) {
    assert.ok(problems.some((why) => why.startsWith(`${name} is inherit`)));
  }
});

test("verifyProfile rejects a server tool named other", () => {
  const profile = makeProfile([{ name: "other", state: "review" }]);
  const problems = verifyProfile(profile, [writer("other")]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /server has a tool named other/);
});

test("verifyProfile rejects an empty profile", () => {
  assert.deepEqual(verifyProfile(makeProfile([]), []), ["the profile has no tools"]);
  assert.deepEqual(verifyProfile({}, []), ["the profile has no tools"]);
  assert.deepEqual(verifyProfile(undefined, []), ["the profile has no tools"]);
});

test("syncProfile adds new tools by hint before other and keeps other last", () => {
  const profile = makeProfile([
    { name: "a", state: "review" },
    { name: "other", state: "review" },
  ]);
  const { profile: next, added, removed } = syncProfile(profile, [writer("a"), destructive("danger"), readOnly("peek")]);
  assert.deepEqual(next.tools, [
    { name: "a", state: "review" },
    { name: "danger", state: "block" },
    { name: "peek", state: "review" },
    { name: "other", state: "review" },
  ]);
  assert.deepEqual(added, [
    { name: "danger", state: "block" },
    { name: "peek", state: "review" },
  ]);
  assert.deepEqual(removed, []);
});

test("syncProfile drops removed tools and keeps existing states", () => {
  const profile = makeProfile([
    { name: "gone", state: "review" },
    { name: "risky", state: "review" },
    { name: "other", state: "block" },
  ]);
  const { profile: next, removed } = syncProfile(profile, [destructive("risky")]);
  assert.deepEqual(removed, ["gone"]);
  assert.deepEqual(next.tools, [
    { name: "risky", state: "review" },
    { name: "other", state: "block" },
  ]);
});

test("syncProfile bumps the minor version only when something changed", () => {
  const profile = makeProfile([
    { name: "a", state: "review" },
    { name: "other", state: "review" },
  ]);
  assert.equal(syncProfile(profile, [writer("a"), writer("b")]).profile.version, "1.1.0");
  assert.equal(syncProfile(profile, []).profile.version, "1.1.0");
  const unchanged = syncProfile(profile, [writer("a")]);
  assert.equal(unchanged.profile.version, "1.0.0");
  assert.deepEqual(unchanged.profile, profile);
});

test("nextMinor increments the minor and resets the patch", () => {
  assert.equal(nextMinor("1.0.0"), "1.1.0");
  assert.equal(nextMinor("2.9.4"), "2.10.0");
});

test("nextMinor throws on a version that is not semver", () => {
  assert.throws(() => nextMinor("1.0"), /not major\.minor\.patch/);
  assert.throws(() => nextMinor("v1.0.0"), /not major\.minor\.patch/);
  assert.throws(() => nextMinor(undefined), /not major\.minor\.patch/);
});

test("sameProfile ignores key order and tool order but sees state changes", () => {
  const a = { id: "x", version: "1.0.0", tools: [{ name: "a", state: "review" }, { name: "b", state: "block" }] };
  const b = { tools: [{ state: "block", name: "b" }, { state: "review", name: "a" }], version: "1.0.0", id: "x" };
  assert.ok(sameProfile(a, b));
  assert.deepEqual(normalize(a), normalize(b));

  const c = { ...b, tools: [{ state: "review", name: "b" }, { state: "review", name: "a" }] };
  assert.equal(sameProfile(a, c), false);
});

test("format round-trips the real profile byte for byte", () => {
  const raw = readFileSync(REAL_PROFILE, "utf8").replace(/\r\n/g, "\n");
  assert.equal(format(JSON.parse(raw)), raw);
});

test("format output parses back to the synced profile", () => {
  const profile = JSON.parse(readFileSync(REAL_PROFILE, "utf8"));
  const { profile: next } = syncProfile(profile, [destructive("brand_new"), readOnly("workspace_read")]);
  assert.deepEqual(JSON.parse(format(next)), next);
});

test("run --check passes a consistent profile", () => {
  const profile = makeProfile([
    { name: "a", state: "review" },
    { name: "other", state: "review" },
  ]);
  withTemp(profile, { tools: [writer("a")] }, ({ profilePath, surfacePath, log, lines }) => {
    const result = run(["--check"], { profilePath, surfacePath, log });
    assert.equal(result.code, 0);
    assert.equal(lines.length, 1);
  });
});

test("run --check reports problems as GitHub errors", () => {
  const profile = makeProfile([{ name: "other", state: "review" }]);
  withTemp(profile, { tools: [writer("fresh")] }, ({ profilePath, surfacePath, log }) => {
    const result = run(["--check"], { profilePath, surfacePath, log });
    assert.equal(result.code, 1);
    assert.match(result.error, /^::error file=.*profile\.json::fresh is a tool the profile does not name/);
  });
});

test("run --sync writes the file only when something changed", () => {
  const profile = makeProfile([
    { name: "a", state: "review" },
    { name: "other", state: "review" },
  ]);
  withTemp(profile, { tools: [writer("a"), destructive("b")] }, ({ profilePath, surfacePath, log, lines }) => {
    const first = run(["--sync"], { profilePath, surfacePath, log });
    assert.equal(first.code, 0);
    assert.equal(first.changed, true);
    const written = JSON.parse(readFileSync(profilePath, "utf8"));
    assert.equal(written.version, "1.1.0");
    assert.deepEqual(written.tools.map((entry) => entry.name), ["a", "b", "other"]);
    assert.equal(written.tools[1].state, "block");
    assert.ok(lines.some((line) => line.includes("added b as block")));

    const before = readFileSync(profilePath, "utf8");
    const second = run(["--sync"], { profilePath, surfacePath, log });
    assert.equal(second.code, 0);
    assert.equal(second.changed, false);
    assert.equal(readFileSync(profilePath, "utf8"), before);
  });
});

test("run --sync leaves an unchanged profile untouched on disk", () => {
  const profile = makeProfile([
    { name: "a", state: "review" },
    { name: "other", state: "review" },
  ]);
  withTemp(profile, { tools: [writer("a")] }, ({ profilePath, surfacePath, log }) => {
    writeFileSync(profilePath, `${JSON.stringify(profile)}\n`);
    const before = readFileSync(profilePath, "utf8");
    assert.equal(run(["--sync"], { profilePath, surfacePath, log }).changed, false);
    assert.equal(readFileSync(profilePath, "utf8"), before);
  });
});

test("run --compare returns 0 for equal content and 3 for different content", () => {
  const profile = makeProfile([
    { name: "a", state: "review" },
    { name: "other", state: "review" },
  ]);
  withTemp(profile, { tools: [] }, ({ dir, profilePath, surfacePath, log }) => {
    const reordered = join(dir, "reordered.json");
    writeFileSync(
      reordered,
      JSON.stringify({ tools: [{ state: "review", name: "other" }, { state: "review", name: "a" }], name: "Test", version: "1.0.0", id: "mcp.test" }),
    );
    assert.equal(run(["--compare", reordered], { profilePath, surfacePath, log }).code, 0);

    const different = join(dir, "different.json");
    writeFileSync(different, JSON.stringify({ ...profile, tools: [{ name: "a", state: "block" }, { name: "other", state: "review" }] }));
    assert.equal(run(["--compare", different], { profilePath, surfacePath, log }).code, 3);
  });
});

test("run rejects bad arguments with code 2", () => {
  const profile = makeProfile([{ name: "other", state: "review" }]);
  withTemp(profile, { tools: [] }, ({ profilePath, surfacePath, log }) => {
    const options = { profilePath, surfacePath, log };
    assert.equal(run([], options).code, 2);
    assert.equal(run(["--nope"], options).code, 2);
    assert.equal(run(["--check", "extra"], options).code, 2);
    assert.equal(run(["--sync", "extra"], options).code, 2);
    assert.equal(run(["--compare"], options).code, 2);
    assert.equal(run(["--compare", "a", "b"], options).code, 2);
    assert.match(run([], options).error, /usage/);
  });
});
