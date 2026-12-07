// LobeHub only publishes for a signed-in person, so this only refreshes the manifest: scripts/release.sh publishes it.
import { execFileSync, execSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

export const MARKET_CLI = "@lobehub/market-cli@0.0.43";
export const AT = "listings/lobehub/tisty/lhm.plugin.json";
// A profile of its own, so reading the tools never opens the door on anybody's real data.
const PROFILE = "lobehub-listing";
const USAGE = "usage: node scripts/lobehub.mjs <version, like 1.33.0> <path-to-tisty> [--force]";

export function parseArgs(argv) {
  let force = false;
  const positional = [];
  for (const arg of argv) {
    if (arg === "--force") force = true;
    else if (arg === "--if-changed") force = false;
    else if (arg.startsWith("-")) return { error: `unknown option: ${arg}\n${USAGE}` };
    else positional.push(arg);
  }
  const [version, tisty, extra] = positional;
  if (extra !== undefined || !/^\d+\.\d+\.\d+$/.test(version ?? "") || !tisty) {
    return { error: USAGE };
  }
  return { version, tisty, force };
}

export function surfaceOf(manifest) {
  return {
    tools: manifest.tools ?? [],
    resources: manifest.resources ?? [],
    prompts: manifest.prompts ?? [],
  };
}

export function surfaceChanged(current, fresh) {
  return !isDeepStrictEqual(surfaceOf(current), surfaceOf(fresh));
}

export function buildManifest(current, fresh, version) {
  return {
    ...current,
    version,
    icon: typeof current.icon === "string" ? current.icon.replace(/\/v\d+\.\d+\.\d+\//, `/v${version}/`) : current.icon,
    ...surfaceOf(fresh),
  };
}

function checkVersion(tisty, version) {
  const said = execFileSync(tisty, ["--version"], { encoding: "utf8" }).trim();
  if (said !== `tisty ${version}`) {
    throw new Error(`${tisty} says «${said}», not tisty ${version}: point at the release being listed`);
  }
}

function probeMarketCli(tisty, description) {
  const scratch = mkdtempSync(join(tmpdir(), "lobehub-"));
  try {
    // init infers the description from package.json when the server does not give one.
    writeFileSync(join(scratch, "package.json"), JSON.stringify({ description }));
    // npx needs a shell on Windows, which splits on spaces: the whole server command goes as one quoted word.
    execSync(
      `npx -y ${MARKET_CLI} plugin init --stdio "${tisty} mcp" --dir "${scratch}" --force`,
      { stdio: "inherit", env: { ...process.env, TISTY_PROFILE: PROFILE } },
    );
    return JSON.parse(readFileSync(join(scratch, "lhm.plugin.json"), "utf8"));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function refresh({
  version,
  tisty,
  force = false,
  manifestPath = AT,
  verifyVersion = checkVersion,
  probe = probeMarketCli,
}) {
  verifyVersion(tisty, version);
  const current = JSON.parse(readFileSync(manifestPath, "utf8"));
  const fresh = probe(tisty, current.description);
  const changed = surfaceChanged(current, fresh);
  if (!changed && !force) {
    return {
      updated: false,
      changed: false,
      version,
      currentVersion: current.version,
      manifestPath,
    };
  }
  const next = buildManifest(current, fresh, version);
  writeFileSync(manifestPath, `${JSON.stringify(next, null, 2)}\n`);
  return {
    updated: true,
    changed,
    version,
    currentVersion: current.version,
    toolsCount: next.tools.length,
    manifestPath,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.error) {
    console.error(parsed.error);
    process.exit(2);
  }
  if (/\s/.test(parsed.tisty)) {
    console.error(`the server's path cannot hold spaces, because LobeHub's CLI takes it as one command: ${parsed.tisty}`);
    process.exit(2);
  }
  try {
    const result = refresh(parsed);
    if (result.updated) {
      console.log(`${result.manifestPath}: ${result.version}, ${result.toolsCount} tool(s)`);
    } else {
      console.log(`${result.manifestPath}: MCP surface unchanged in Tisty ${result.version}, kept ${result.currentVersion}`);
    }
  } catch (why) {
    console.error(why.message);
    process.exit(1);
  }
}
