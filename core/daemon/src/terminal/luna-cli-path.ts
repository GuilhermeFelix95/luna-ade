import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve as resolvePath } from "node:path";

// Where the Luna CLI lives, for the PATH entry and LUNA_HOOK_CLI every terminal gets. Kept
// apart from terminal.ts so the daemon can resolve it without loading node-pty.

const require = createRequire(import.meta.url);
const LUNA_CLI_BIN_ENTRY = "@getluna/cli/bin/luna";

export function resolveExternalProcessPath(filePath: string): string {
  return filePath.replace(/\.asar(?=[/\\]|$)/, ".asar.unpacked");
}

export function resolveLunaCliBinDir(): string | null {
  const cliExecutable = resolveLunaCliExecutablePath();
  return cliExecutable ? dirname(cliExecutable) : null;
}

export function resolveLunaCliExecutablePath(): string | null {
  const configuredCli = process.env.LUNA_CLI?.trim();
  if (configuredCli) {
    return resolvePath(configuredCli);
  }

  const cliEntrypoint = resolveLunaCliBinEntrypoint();
  if (!cliEntrypoint) {
    return null;
  }

  const externalCliEntrypoint = resolveExternalProcessPath(cliEntrypoint);
  const npmBinDir = findNpmBinDir(dirname(externalCliEntrypoint));
  if (npmBinDir) {
    const shim = resolveLunaCliShim(npmBinDir);
    if (shim) {
      return shim;
    }
  }

  return externalCliEntrypoint;
}

function resolveLunaCliBinEntrypoint(): string | null {
  try {
    return require.resolve(LUNA_CLI_BIN_ENTRY);
  } catch {
    return null;
  }
}

function findNpmBinDir(startPath: string): string | null {
  let current = startPath;
  while (true) {
    const candidate = join(current, "node_modules", ".bin");
    if (hasLunaCliShim(candidate)) {
      return candidate;
    }

    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

function hasLunaCliShim(binDir: string): boolean {
  return resolveLunaCliShim(binDir) !== null;
}

function resolveLunaCliShim(binDir: string): string | null {
  for (const name of lunaCliShimNames()) {
    const candidate = join(binDir, name);
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function lunaCliShimNames(): string[] {
  return process.platform === "win32" ? ["luna.cmd", "luna.exe", "luna"] : ["luna"];
}
