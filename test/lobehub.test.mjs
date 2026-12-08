import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { parseArgs, refresh, surfaceChanged } from "../scripts/lobehub.mjs";

function makeManifest(overrides = {}) {
  return {
    identifier: "tisty",
    name: "Tisty",
    author: "Mario Hidalgo",
    homepage: "https://tisty.app",
    description: "Task and doc workspace",
    tags: ["tasks", "notes"],
    version: "1.51.0",
    icon: "https://example.com/releases/download/v1.51.0/icon.png",
    tools: [{ name: "workspace_read" }],
    resources: [{ uri: "tisty://inbox" }],
    prompts: [{ name: "tidy" }],
    ...overrides,
  };
}

function withTempManifest(manifest, fn) {
  const dir = mkdtempSync(join(tmpdir(), "lobehub-test-"));
  const manifestPath = join(dir, "lhm.plugin.json");
  const raw = `${JSON.stringify(manifest, null, 2)}\n`;
  writeFileSync(manifestPath, raw);
  try {
    return fn({ dir, manifestPath, raw });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("parseArgs accepts valid arguments and rejects invalid flags or shapes", () => {
  assert.deepEqual(parseArgs(["1.52.0", "/bin/tisty"]), {
    version: "1.52.0",
    tisty: "/bin/tisty",
    ifChanged: false,
  });
  assert.deepEqual(parseArgs(["1.52.0", "/bin/tisty", "--if-changed"]), {
    version: "1.52.0",
    tisty: "/bin/tisty",
    ifChanged: true,
  });

  assert.match(parseArgs(["1.52.0", "/bin/tisty", "--bogus"]).error, /unknown option: --bogus/);
  assert.match(parseArgs(["1.52.0", "/bin/tisty", "--force"]).error, /unknown option: --force/);
  assert.match(parseArgs(["v1.52.0", "/bin/tisty"]).error, /usage:/);
  assert.match(parseArgs(["1.52", "/bin/tisty"]).error, /usage:/);
  assert.match(parseArgs(["1.52.0"]).error, /usage:/);
  assert.match(parseArgs(["1.52.0", "/bin/tisty", "extra"]).error, /usage:/);
  assert.match(parseArgs([]).error, /usage:/);
});

test("surfaceChanged detects differences only in tools, resources, and prompts", () => {
  const base = makeManifest();
  assert.equal(surfaceChanged(base, { ...base, version: "1.52.0", description: "other" }), false);
  assert.equal(surfaceChanged({ tools: [] }, {}), false);

  assert.equal(surfaceChanged(base, { ...base, tools: [{ name: "task_create" }] }), true);
  assert.equal(surfaceChanged(base, { ...base, resources: [] }), true);
  assert.equal(surfaceChanged(base, { ...base, prompts: [{ name: "tidy" }, { name: "plan" }] }), true);
});

test("refresh updates version and icon by default even when surface is unchanged", () => {
  const current = makeManifest();
  withTempManifest(current, ({ manifestPath }) => {
    const result = refresh({
      version: "1.52.0",
      tisty: "/bin/tisty",
      manifestPath,
      verifyVersion: () => {},
      probe: () => ({
        tools: current.tools,
        resources: current.resources,
        prompts: current.prompts,
      }),
    });

    assert.deepEqual(result, {
      updated: true,
      changed: false,
      version: "1.52.0",
      currentVersion: "1.51.0",
      toolsCount: 1,
      manifestPath,
    });
    const written = JSON.parse(readFileSync(manifestPath, "utf8"));
    assert.equal(written.version, "1.52.0");
    assert.equal(written.icon, "https://example.com/releases/download/v1.52.0/icon.png");
    assert.equal(written.identifier, current.identifier);
    assert.equal(written.author, current.author);
    assert.deepEqual(written.tags, current.tags);
    assert.equal(written.description, current.description);
  });
});

test("refresh leaves the manifest file untouched when ifChanged is true and surface is unchanged", () => {
  const current = makeManifest();
  withTempManifest(current, ({ manifestPath, raw }) => {
    const result = refresh({
      version: "1.52.0",
      tisty: "/bin/tisty",
      ifChanged: true,
      manifestPath,
      verifyVersion: () => {},
      probe: () => ({
        tools: current.tools,
        resources: current.resources,
        prompts: current.prompts,
      }),
    });

    assert.deepEqual(result, {
      updated: false,
      changed: false,
      version: "1.52.0",
      currentVersion: "1.51.0",
      manifestPath,
    });
    assert.equal(readFileSync(manifestPath, "utf8"), raw);
  });
});

test("refresh updates manifest and preserves owner metadata when tools, resources, or prompts change", () => {
  const cases = [
    {
      tools: [{ name: "workspace_read" }, { name: "task_create" }],
      resources: makeManifest().resources,
      prompts: makeManifest().prompts,
    },
    {
      tools: makeManifest().tools,
      resources: [{ uri: "tisty://today" }],
      prompts: makeManifest().prompts,
    },
    {
      tools: makeManifest().tools,
      resources: makeManifest().resources,
      prompts: [{ name: "tidy" }, { name: "daily" }],
    },
  ];

  for (const ifChanged of [false, true]) {
    for (const fresh of cases) {
      const current = makeManifest();
      withTempManifest(current, ({ manifestPath }) => {
        const result = refresh({
          version: "1.52.0",
          tisty: "/bin/tisty",
          ifChanged,
          manifestPath,
          verifyVersion: () => {},
          probe: () => ({ ...fresh, author: "ignored", tags: ["ignored"] }),
        });

        assert.equal(result.updated, true);
        assert.equal(result.changed, true);
        assert.equal(result.toolsCount, fresh.tools.length);

        const written = JSON.parse(readFileSync(manifestPath, "utf8"));
        assert.equal(written.version, "1.52.0");
        assert.equal(written.icon, "https://example.com/releases/download/v1.52.0/icon.png");
        assert.deepEqual(written.tools, fresh.tools);
        assert.deepEqual(written.resources, fresh.resources);
        assert.deepEqual(written.prompts, fresh.prompts);
        assert.equal(written.identifier, current.identifier);
        assert.equal(written.name, current.name);
        assert.equal(written.author, current.author);
        assert.equal(written.homepage, current.homepage);
        assert.equal(written.description, current.description);
        assert.deepEqual(written.tags, current.tags);
      });
    }
  }
});
