import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { test } from "node:test";

import { checkCompat, MINIMUM_TISTY, NAMED_TOOLS, PROMPTS, verifySurface } from "../scripts/compat.mjs";

function fullTools() {
  return Object.entries(NAMED_TOOLS).map(([name, args]) => ({
    name,
    inputSchema: { properties: Object.fromEntries(args.map((arg) => [arg, { type: "string" }])) },
  }));
}

function fullPrompts() {
  return PROMPTS.map((name) => ({ name }));
}

function fakeServer({ serverInfo = { name: "tisty", version: MINIMUM_TISTY }, tools = fullTools(), prompts = fullPrompts() } = {}) {
  const spawned = [];
  const start = (command, args, opts) => {
    const child = new EventEmitter();
    child.stdin = new PassThrough();
    child.stdout = new PassThrough();
    child.exitCode = null;
    child.signalCode = null;
    const rl = createInterface({ input: child.stdin });
    rl.on("line", (line) => {
      const msg = JSON.parse(line);
      if (msg.id === undefined) return;
      let result = {};
      if (msg.method === "initialize") result = { protocolVersion: "2025-06-18", serverInfo };
      else if (msg.method === "tools/list") result = { tools };
      else if (msg.method === "prompts/list") result = { prompts };
      child.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: msg.id, result })}\n`);
    });
    child.kill = () => {
      child.closedByClient = true;
      rl.close();
      child.exitCode = 0;
      child.emit("exit", 0, null);
      child.emit("close", 0, null);
    };
    spawned.push({ command, args, opts, child });
    return child;
  };
  return { start, spawned };
}

test("verifySurface passes with the 11 named tools, tidy prompt, and version >= 1.52.0", () => {
  assert.equal(Object.keys(NAMED_TOOLS).length, 11);
  assert.deepEqual(PROMPTS, ["tidy"]);

  const summary = verifySurface({
    serverInfo: { name: "tisty", version: MINIMUM_TISTY },
    tools: fullTools(),
    prompts: fullPrompts(),
  });
  assert.equal(summary, `tisty ${MINIMUM_TISTY}: 11 tools and 1 prompts, all the named ones present`);

  const newer = verifySurface({
    serverInfo: { name: "tisty", version: "1.60.2" },
    tools: [...fullTools(), { name: "extra_tool", inputSchema: { properties: {} } }],
    prompts: [...fullPrompts(), { name: "extra_prompt" }],
  });
  assert.equal(newer, "tisty 1.60.2: 12 tools and 2 prompts, all the named ones present");
});

test("verifySurface fails when a named tool is missing", () => {
  const tools = fullTools().filter((tool) => tool.name !== "doc_annotate");
  assert.throws(
    () => verifySurface({ serverInfo: { name: "tisty", version: MINIMUM_TISTY }, tools, prompts: fullPrompts() }),
    /the plugin's docs name tools this Tisty no longer has: doc_annotate/,
  );
});

test("verifySurface fails when an argument is missing from a tool", () => {
  const tools = fullTools().map((tool) =>
    tool.name === "workspace_catch_up" ? { ...tool, inputSchema: { properties: {} } } : tool,
  );
  assert.throws(
    () => verifySurface({ serverInfo: { name: "tisty", version: MINIMUM_TISTY }, tools, prompts: fullPrompts() }),
    /the plugin's docs name arguments this Tisty does not take: workspace_catch_up\.since/,
  );
});

test("verifySurface fails when the tidy prompt is missing", () => {
  assert.throws(
    () => verifySurface({ serverInfo: { name: "tisty", version: MINIMUM_TISTY }, tools: fullTools(), prompts: [] }),
    /the plugin's docs name prompts this Tisty no longer offers: tidy/,
  );
});

test("verifySurface fails when version is below 1.52.0 or missing", () => {
  for (const bad of ["1.51.9", "1.9.0", "0.99.0", "", "dev"]) {
    assert.throws(
      () => verifySurface({ serverInfo: { name: "tisty", version: bad }, tools: fullTools(), prompts: fullPrompts() }),
      /the plugin needs Tisty 1\.52\.0/,
    );
  }
});

test("checkCompat queries simulated server with plugin-compat profile and closes client", async () => {
  const okServer = fakeServer({ serverInfo: { name: "tisty", version: "1.53.0" } });
  const summary = await checkCompat("/fake/tisty", { start: okServer.start });

  assert.equal(summary, "tisty 1.53.0: 11 tools and 1 prompts, all the named ones present");
  assert.equal(okServer.spawned.length, 1);
  assert.equal(okServer.spawned[0].command, "/fake/tisty");
  assert.deepEqual(okServer.spawned[0].args, ["mcp"]);
  assert.equal(okServer.spawned[0].opts.env.TISTY_PROFILE, "plugin-compat");
  assert.equal(okServer.spawned[0].child.closedByClient, true);

  const oldServer = fakeServer({ serverInfo: { name: "tisty", version: "1.51.0" } });
  await assert.rejects(
    checkCompat("/fake/tisty", { start: oldServer.start }),
    /the plugin needs Tisty 1\.52\.0/,
  );
  assert.equal(oldServer.spawned[0].child.closedByClient, true);
});
