import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_PROTOCOL_VERSION = "2025-06-18";

/** JSON-RPC client over newline-delimited stdio streams (or a spawned MCP server). */
export function createMcpClient({
  input,
  output,
  child,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  label = "server",
}) {
  const lines = createInterface({ input });
  const waiting = new Map();
  let nextId = 1;
  let closed = false;
  let closing;
  let failure;
  let settled = false;
  let exitStatus;

  const rejectAll = (error) => {
    for (const entry of waiting.values()) {
      clearTimeout(entry.timer);
      entry.reject(error);
    }
    waiting.clear();
  };

  const fail = (error) => {
    if (closed) return;
    if (!failure) failure = error;
    closed = true;
    rejectAll(failure);
    lines.close();
    try {
      output.end();
    } catch {}
  };

  output.on("error", (why) => {
    if (child && (why.code === "EPIPE" || why.code === "ERR_STREAM_DESTROYED")) return;
    fail(new Error(`${label} input failed: ${why.message}`));
  });

  lines.on("error", (why) => {
    fail(new Error(`${label} output failed: ${why.message}`));
  });

  lines.on("line", (line) => {
    if (closed || !line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      fail(new Error(`${label} wrote something that is not JSON on stdout: ${line.slice(0, 200)}`));
      return;
    }
    if (!message || typeof message !== "object") return;
    if (message.id === undefined || message.id === null) return;
    if ("method" in message || (!("result" in message) && !("error" in message))) return;
    const entry = waiting.get(message.id);
    if (!entry) return;
    waiting.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) {
      const error = new Error(`${entry.method} failed: ${message.error.message}`);
      error.code = message.error.code;
      error.data = message.error.data;
      entry.reject(error);
    } else {
      entry.resolve(message.result);
    }
  });

  if (child) {
    child.on("error", (why) => {
      settled = true;
      fail(new Error(`${label} could not start: ${why.message}`));
    });
    child.on("exit", (code, signal) => {
      settled = true;
      exitStatus = signal ?? `exit ${code}`;
    });
    child.on("close", (code, signal) => {
      settled = true;
      const how = exitStatus ?? signal ?? `exit ${code}`;
      fail(new Error(`the server stopped before answering (${how})`));
    });
  } else {
    lines.on("close", () => fail(new Error("the server stopped before answering")));
  }

  const request = (method, params = {}) => {
    if (closed) return Promise.reject(failure ?? new Error(`${label} is closed`));
    const id = nextId++;
    return new Promise((resolve, reject) => {
      let timer;
      if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
        timer = setTimeout(() => {
          fail(new Error(`${label} did not answer ${method} within ${timeoutMs}ms`));
        }, timeoutMs);
        timer.unref?.();
      }
      waiting.set(id, { method, resolve, reject, timer });
      try {
        output.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
      } catch (why) {
        waiting.delete(id);
        clearTimeout(timer);
        reject(why);
      }
    });
  };

  const notify = (method, params) => {
    if (closed) throw failure ?? new Error(`${label} is closed`);
    const payload = params === undefined ? { jsonrpc: "2.0", method } : { jsonrpc: "2.0", method, params };
    output.write(`${JSON.stringify(payload)}\n`);
  };

  const initialize = async ({
    clientInfo = { name: "mcp-client", version: "1" },
    protocolVersion = DEFAULT_PROTOCOL_VERSION,
    capabilities = {},
  } = {}) => {
    const result = await request("initialize", { protocolVersion, capabilities, clientInfo });
    notify("notifications/initialized");
    return result;
  };

  const close = () => {
    if (closing) return closing;
    closing = (async () => {
      if (!closed) {
        closed = true;
        failure = new Error(`${label} is closed`);
        rejectAll(failure);
        lines.close();
        try {
          output.end();
        } catch {}
      }
      if (!child || settled || child.exitCode !== null || child.signalCode !== null) return;
      await new Promise((done) => {
        let finished = false;
        let forceKill;
        const finish = () => {
          if (finished) return;
          finished = true;
          clearTimeout(forceKill);
          child.off("exit", finish);
          child.off("close", finish);
          child.off("error", finish);
          done();
        };
        forceKill = setTimeout(() => {
          try {
            child.kill("SIGKILL");
          } catch {}
          finish();
        }, 1000);
        forceKill.unref?.();
        child.on("exit", finish);
        child.on("close", finish);
        child.on("error", finish);
        try {
          if (child.kill() === false && (settled || child.exitCode !== null || child.signalCode !== null)) {
            finish();
          }
        } catch {
          finish();
        }
      });
    })();
    return closing;
  };

  return { request, notify, initialize, close };
}

/** Spawns a stdio MCP server and returns an initialized-ready JSON-RPC client. */
export function connectMcp(
  command,
  args = [],
  {
    env = process.env,
    cwd,
    stdio = ["pipe", "pipe", "inherit"],
    timeoutMs = DEFAULT_TIMEOUT_MS,
    label = command,
    start = spawn,
  } = {},
) {
  let child;
  try {
    child = start(command, args, { env, cwd, stdio, windowsHide: true });
  } catch (why) {
    throw new Error(`${command} could not start: ${why.message}`);
  }
  return createMcpClient({
    input: child.stdout,
    output: child.stdin,
    child,
    timeoutMs,
    label,
  });
}
