import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { test } from "node:test";

import { connectMcp, createMcpClient } from "../scripts/mcp-client.mjs";

function makePipes() {
  const input = new PassThrough();
  const output = new PassThrough();
  const lines = createInterface({ input: output });
  const received = [];
  const waiters = [];

  lines.on("line", (line) => {
    const message = JSON.parse(line);
    const next = waiters.shift();
    if (next) next(message);
    else received.push(message);
  });

  return {
    input,
    output,
    send: (msg) => input.write(`${JSON.stringify(msg)}\n`),
    nextRequest: () => (received.length ? Promise.resolve(received.shift()) : new Promise((r) => waiters.push(r))),
    cleanup: () => {
      lines.close();
      input.end();
      output.end();
    },
  };
}

function makeFakeChild() {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.exitCode = null;
  child.signalCode = null;
  child.killedWith = [];
  child.kill = (signal) => {
    child.killedWith.push(signal ?? "SIGTERM");
    child.exitCode = 0;
    child.emit("exit", 0, null);
    child.emit("close", 0, null);
  };
  return child;
}

test("initialize sends initialize + notifications/initialized and request/notify round-trip", async () => {
  const pipes = makePipes();
  const client = createMcpClient({ input: pipes.input, output: pipes.output, label: "fake" });
  try {
    const initPromise = client.initialize({
      clientInfo: { name: "test-client", version: "2" },
      protocolVersion: "2025-06-18",
    });
    const initReq = await pipes.nextRequest();
    assert.equal(initReq.method, "initialize");
    assert.deepEqual(initReq.params, {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test-client", version: "2" },
    });
    pipes.send({ jsonrpc: "2.0", id: initReq.id, result: { serverInfo: { name: "tisty", version: "1.52.0" } } });

    const hello = await initPromise;
    assert.deepEqual(hello, { serverInfo: { name: "tisty", version: "1.52.0" } });

    const initializedNote = await pipes.nextRequest();
    assert.equal(initializedNote.id, undefined);
    assert.equal(initializedNote.method, "notifications/initialized");
    assert.equal("params" in initializedNote, false);

    client.notify("custom/note", { ok: true });
    const customNote = await pipes.nextRequest();
    assert.equal(customNote.id, undefined);
    assert.deepEqual(customNote, { jsonrpc: "2.0", method: "custom/note", params: { ok: true } });

    const listPromise = client.request("tools/list", { cursor: "next" });
    const listReq = await pipes.nextRequest();
    assert.equal(listReq.method, "tools/list");
    assert.deepEqual(listReq.params, { cursor: "next" });

    // Unsolicited server notifications must be ignored.
    pipes.send({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
    pipes.send({ jsonrpc: "2.0", id: listReq.id, result: { tools: [{ name: "workspace_read" }] } });
    assert.deepEqual(await listPromise, { tools: [{ name: "workspace_read" }] });
  } finally {
    await client.close();
    pipes.cleanup();
  }
});

test("JSON-RPC error rejects with .code and .data", async () => {
  const pipes = makePipes();
  const client = createMcpClient({ input: pipes.input, output: pipes.output });
  try {
    const pending = client.request("tools/call", { name: "missing" });
    const req = await pipes.nextRequest();
    pipes.send({
      jsonrpc: "2.0",
      id: req.id,
      error: { code: -32601, message: "method not found", data: { method: "missing" } },
    });
    await assert.rejects(pending, (err) => {
      assert.match(err.message, /tools\/call failed: method not found/);
      assert.equal(err.code, -32601);
      assert.deepEqual(err.data, { method: "missing" });
      return true;
    });
  } finally {
    await client.close();
    pipes.cleanup();
  }
});

test("invalid JSON on stdout fails pending and subsequent calls", async () => {
  const pipes = makePipes();
  const client = createMcpClient({ input: pipes.input, output: pipes.output, label: "tisty" });
  try {
    const pending = client.request("tools/list");
    await pipes.nextRequest();
    pipes.input.write("not valid json\n");

    await assert.rejects(pending, /tisty wrote something that is not JSON on stdout: not valid json/);
    await assert.rejects(client.request("prompts/list"), /not JSON on stdout/);
    assert.throws(() => client.notify("ping"), /not JSON on stdout/);
  } finally {
    await client.close();
    pipes.cleanup();
  }
});

test("request rejects when server does not answer before timeoutMs", async () => {
  const pipes = makePipes();
  const client = createMcpClient({ input: pipes.input, output: pipes.output, timeoutMs: 25, label: "tisty" });
  try {
    const pending = client.request("tools/list");
    await pipes.nextRequest();
    await assert.rejects(pending, /tisty did not answer tools\/list within 25ms/);
  } finally {
    await client.close();
    pipes.cleanup();
  }
});

test("unexpected child process exit and spawn error fail pending requests", async () => {
  const child = makeFakeChild();
  const client = createMcpClient({ input: child.stdout, output: child.stdin, child, label: "tisty" });
  const lines = createInterface({ input: child.stdin });
  try {
    const sawWrite = new Promise((r) => lines.once("line", r));
    const pending = client.request("initialize");
    await sawWrite;
    child.exitCode = 1;
    child.emit("exit", 1, null);
    child.emit("close", 1, null);
    await assert.rejects(pending, /the server stopped before answering \(exit 1\)/);
  } finally {
    lines.close();
    await client.close();
  }

  const failingChild = makeFakeChild();
  const failingClient = createMcpClient({
    input: failingChild.stdout,
    output: failingChild.stdin,
    child: failingChild,
    label: "tisty",
  });
  try {
    const pending = failingClient.request("initialize");
    failingChild.emit("error", new Error("ENOENT"));
    await assert.rejects(pending, /tisty could not start: ENOENT/);
  } finally {
    await failingClient.close();
  }
});

test("connectMcp wires injected start and closes child cleanly", async () => {
  const child = makeFakeChild();
  const calls = [];
  const client = connectMcp("/bin/tisty", ["mcp"], {
    cwd: "/tmp/work",
    env: { FOO: "bar" },
    start: (command, args, opts) => {
      calls.push({ command, args, opts });
      return child;
    },
  });

  const serverLines = createInterface({ input: child.stdin });
  serverLines.on("line", (line) => {
    const msg = JSON.parse(line);
    if (msg.id !== undefined) {
      child.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { ok: true } })}\n`);
    }
  });

  try {
    assert.equal(calls.length, 1);
    assert.equal(calls[0].command, "/bin/tisty");
    assert.deepEqual(calls[0].args, ["mcp"]);
    assert.equal(calls[0].opts.cwd, "/tmp/work");
    assert.deepEqual(calls[0].opts.env, { FOO: "bar" });
    assert.equal(calls[0].opts.windowsHide, true);

    assert.deepEqual(await client.initialize(), { ok: true });
  } finally {
    serverLines.close();
    await client.close();
  }
  assert.deepEqual(child.killedWith, ["SIGTERM"]);

  assert.throws(
    () =>
      connectMcp("missing-bin", [], {
        start: () => {
          throw new Error("spawn failed");
        },
      }),
    /missing-bin could not start: spawn failed/,
  );
});

test("blank and whitespace-only lines on stdout are ignored", async () => {
  const pipes = makePipes();
  const client = createMcpClient({ input: pipes.input, output: pipes.output, label: "tisty" });
  try {
    const pending = client.request("tools/list");
    const req = await pipes.nextRequest();
    pipes.input.write("\n   \n\t \n");
    pipes.send({ jsonrpc: "2.0", id: req.id, result: { tools: [] } });
    assert.deepEqual(await pending, { tools: [] });
  } finally {
    await client.close();
    pipes.cleanup();
  }
});

test("server-to-client requests sharing a pending id do not resolve client requests", async () => {
  const pipes = makePipes();
  const client = createMcpClient({ input: pipes.input, output: pipes.output, label: "tisty" });
  try {
    const pending = client.request("tools/list");
    const req = await pipes.nextRequest();
    let settled = false;
    pending.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );

    pipes.send({ jsonrpc: "2.0", id: req.id, method: "roots/list", params: {} });
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(settled, false);

    pipes.send({ jsonrpc: "2.0", id: req.id, result: { tools: [{ name: "workspace_guide" }] } });
    assert.deepEqual(await pending, { tools: [{ name: "workspace_guide" }] });
  } finally {
    await client.close();
    pipes.cleanup();
  }
});

test("close() is idempotent across concurrent calls, cleans listeners, and resolves on error+close without exit", async () => {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.exitCode = null;
  child.signalCode = null;
  let kills = 0;
  child.kill = () => {
    kills += 1;
    setTimeout(() => {
      child.emit("error", new Error("ENOENT"));
      child.emit("close", null, null);
    }, 5);
    return true;
  };

  const client = createMcpClient({ input: child.stdout, output: child.stdin, child, label: "tisty" });
  const baseCounts = {
    exit: child.listenerCount("exit"),
    close: child.listenerCount("close"),
    error: child.listenerCount("error"),
  };

  const startedAt = Date.now();
  const first = client.close();
  const second = client.close();
  assert.equal(first, second);
  await Promise.all([first, second]);

  assert.equal(kills, 1);
  assert.ok(Date.now() - startedAt < 500);
  assert.deepEqual(
    {
      exit: child.listenerCount("exit"),
      close: child.listenerCount("close"),
      error: child.listenerCount("error"),
    },
    baseCounts,
  );

  const throwChild = new EventEmitter();
  throwChild.stdin = new PassThrough();
  throwChild.stdout = new PassThrough();
  throwChild.exitCode = null;
  throwChild.signalCode = null;
  throwChild.kill = () => {
    throw new Error("kill failed");
  };
  const throwClient = createMcpClient({ input: throwChild.stdout, output: throwChild.stdin, child: throwChild });
  const throwBase = {
    exit: throwChild.listenerCount("exit"),
    close: throwChild.listenerCount("close"),
    error: throwChild.listenerCount("error"),
  };
  await throwClient.close();
  assert.deepEqual(
    {
      exit: throwChild.listenerCount("exit"),
      close: throwChild.listenerCount("close"),
      error: throwChild.listenerCount("error"),
    },
    throwBase,
  );
});

test("input stream errors fail pending requests without throwing an unhandled error", async () => {
  const pipes = makePipes();
  const client = createMcpClient({ input: pipes.input, output: pipes.output, label: "tisty" });
  try {
    const pending = client.request("tools/list");
    await pipes.nextRequest();
    pipes.input.destroy(new Error("read failed"));
    await assert.rejects(pending, /tisty output failed: read failed/);
    await assert.rejects(client.request("prompts/list"), /tisty output failed: read failed/);
  } finally {
    await client.close();
    pipes.cleanup();
  }
});
