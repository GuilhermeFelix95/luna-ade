#!/usr/bin/env node
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STAMP_VERSION = 1;
const IGNORED_DIRS = new Set(["node_modules", "dist", ".git", ".turbo", ".dev"]);
const TEST_FILE_RE = /\.(test|spec)\.[cm]?[jt]sx?$/i;

/**
 * Package build graph for internal server/CLI dependencies.
 * Each node lists its own input paths and upstream workspace dependencies.
 */
const PACKAGES = [
  {
    id: "protocol",
    name: "@getluna/protocol",
    dir: "core/protocol",
    deps: [],
    inputs: [
      "core/protocol/src",
      "core/protocol/scripts",
      "core/protocol/package.json",
      "core/protocol/tsconfig.json",
    ],
    ignorePrefixes: ["core/protocol/src/generated/"],
    requiredOutputs: ["core/protocol/dist/addresses.js"],
    buildArgs: ["run", "build", "--workspace=@getluna/protocol"],
  },
  {
    id: "highlight",
    name: "@getluna/highlight",
    dir: "core/highlight",
    deps: [],
    inputs: [
      "core/highlight/src",
      "core/highlight/package.json",
      "core/highlight/tsconfig.json",
    ],
    requiredOutputs: ["core/highlight/dist/index.js"],
    buildArgs: ["run", "build", "--workspace=@getluna/highlight"],
  },
  {
    id: "client",
    name: "@getluna/client",
    dir: "core/client",
    deps: ["protocol"],
    inputs: [
      "core/client/src",
      "core/client/package.json",
      "core/client/tsconfig.json",
    ],
    requiredOutputs: ["core/client/dist/index.js"],
    buildArgs: ["run", "build:only", "--workspace=@getluna/client"],
  },
  {
    id: "plugin",
    name: "@getluna/plugin",
    dir: "core/plugin",
    deps: ["protocol", "client"],
    inputs: [
      "core/plugin/src",
      "core/plugin/package.json",
      "core/plugin/tsconfig.json",
    ],
    requiredOutputs: ["core/plugin/dist/index.js"],
    buildArgs: ["run", "build", "--workspace=@getluna/plugin"],
  },
  {
    id: "server",
    name: "@getluna/server",
    dir: "core/daemon",
    deps: ["protocol", "client", "highlight", "plugin"],
    inputs: [
      "core/daemon/src",
      "core/daemon/scripts",
      "core/daemon/package.json",
      "core/daemon/tsconfig.server.json",
      "core/daemon/tsconfig.scripts.json",
      "skills",
      "plugins",
    ],
    requiredOutputs: [
      "core/daemon/dist/server/server/exports.js",
      "core/daemon/dist/scripts/mcp-stdio-socket-bridge-cli.mjs",
    ],
    buildArgs: ["run", "build", "--workspace=@getluna/server"],
  },
  {
    id: "cli",
    name: "@getluna/cli",
    dir: "core/cli",
    deps: ["protocol", "client", "server"],
    inputs: [
      "core/cli/src",
      "core/cli/scripts",
      "core/cli/package.json",
    ],
    requiredOutputs: [
      "core/cli/dist/index.js",
      "core/cli/dist/run.js",
    ],
    buildArgs: ["run", "build", "--workspace=@getluna/cli"],
  },
];

function collectFiles(relPath, ignorePrefixes, out) {
  const absPath = path.join(repoRoot, relPath);
  if (!existsSync(absPath)) return;

  const st = statSync(absPath);
  const normalized = relPath.replace(/\\/g, "/");

  if (st.isFile()) {
    if (TEST_FILE_RE.test(normalized)) return;
    if (ignorePrefixes?.some((prefix) => normalized.startsWith(prefix))) return;
    out.push({ path: normalized, size: st.size, mtimeMs: Math.trunc(st.mtimeMs) });
    return;
  }

  if (!st.isDirectory()) return;

  const entries = readdirSync(absPath, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const childRel = `${normalized}/${entry.name}`;
    if (ignorePrefixes?.some((prefix) => childRel.startsWith(prefix))) continue;
    if (entry.isDirectory()) {
      collectFiles(childRel, ignorePrefixes, out);
    } else if (entry.isFile()) {
      if (TEST_FILE_RE.test(entry.name)) continue;
      const childStat = statSync(path.join(repoRoot, childRel));
      out.push({ path: childRel, size: childStat.size, mtimeMs: Math.trunc(childStat.mtimeMs) });
    }
  }
}

function computeSignature(pkg) {
  const files = [];
  for (const input of pkg.inputs) {
    collectFiles(input, pkg.ignorePrefixes, files);
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const hash = createHash("sha256");
  hash.update(`v${STAMP_VERSION}\n`);
  for (const file of files) {
    hash.update(`${file.path}:${file.size}:${file.mtimeMs}\n`);
  }
  return hash.digest("hex");
}

function getStampPath(pkg) {
  return path.join(repoRoot, pkg.dir, "dist", ".dev-build-stamp.json");
}

function readStamp(pkg) {
  const stampPath = getStampPath(pkg);
  if (!existsSync(stampPath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(stampPath, "utf8"));
    return parsed?.version === STAMP_VERSION ? parsed : null;
  } catch {
    return null;
  }
}

function writeStamp(pkg, signature) {
  const stampPath = getStampPath(pkg);
  mkdirSync(path.dirname(stampPath), { recursive: true });
  writeFileSync(stampPath, JSON.stringify({ version: STAMP_VERSION, signature }) + "\n", "utf8");
}

function hasRequiredOutputs(pkg) {
  return pkg.requiredOutputs.every((rel) => existsSync(path.join(repoRoot, rel)));
}

function runNpm(args, label) {
  return new Promise((resolve, reject) => {
    const isWin = process.platform === "win32";
    const cmd = isWin ? (process.env.ComSpec || "cmd.exe") : "npm";
    const cmdArgs = isWin ? ["/d", "/s", "/c", "npm", ...args] : args;
    const child = spawn(cmd, cmdArgs, {
      cwd: repoRoot,
      stdio: "inherit",
      env: process.env,
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${label} falhou com código ${code ?? 1}`));
    });
  });
}

async function main() {
  const startedAt = Date.now();
  const forceClean = process.argv.includes("--clean");

  if (forceClean) {
    console.log("[dev-build] Rebuild completo solicitado (--clean)...");
    await runNpm(["run", "build:server:clean"], "build:server:clean");
    for (const pkg of PACKAGES) {
      writeStamp(pkg, computeSignature(pkg));
    }
    console.log(`[dev-build] Rebuild completo concluído em ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`);
    return;
  }

  const state = new Map();
  for (const pkg of PACKAGES) {
    const signature = computeSignature(pkg);
    const stamp = readStamp(pkg);
    const outputsOk = hasRequiredOutputs(pkg);
    const ownDirty = !outputsOk || !stamp || stamp.signature !== signature;
    state.set(pkg.id, { pkg, signature, ownDirty, rebuilt: false });
  }

  const tasks = new Map();
  const runPkg = (id) => {
    if (tasks.has(id)) return tasks.get(id);
    const entry = state.get(id);
    const promise = (async () => {
      await Promise.all(entry.pkg.deps.map((depId) => runPkg(depId)));
      const depRebuilt = entry.pkg.deps.some((depId) => state.get(depId).rebuilt);
      if (!entry.ownDirty && !depRebuilt) {
        return;
      }
      const reason = !hasRequiredOutputs(entry.pkg)
        ? "dist ausente"
        : entry.ownDirty
          ? "arquivos alterados"
          : "dependência atualizada";
      console.log(`[dev-build] Compilando ${entry.pkg.name} (${reason})...`);
      await runNpm(entry.pkg.buildArgs, entry.pkg.name);
      writeStamp(entry.pkg, entry.signature);
      entry.rebuilt = true;
    })();
    tasks.set(id, promise);
    return promise;
  };

  await Promise.all(PACKAGES.map((pkg) => runPkg(pkg.id)));

  const rebuiltNames = PACKAGES.filter((p) => state.get(p.id).rebuilt).map((p) => p.name);
  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(2);
  if (rebuiltNames.length === 0) {
    console.log(`[dev-build] Pacotes internos atualizados (${elapsed}s).`);
  } else {
    console.log(`[dev-build] Concluído (${rebuiltNames.join(", ")}) em ${elapsed}s.`);
  }
}

main().catch((err) => {
  console.error(`[dev-build] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
