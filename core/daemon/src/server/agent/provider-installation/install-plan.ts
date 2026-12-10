import path from "node:path";
import type { ProviderInstallSpec } from "@getluna/plugin/server/provider";
import type { AgentProvider } from "../agent-sdk-types.js";
import { resolveLunaHome } from "../../luna-home.js";

/** What Luna runs to install one provider on this machine. */
export interface InstallPlan {
  /** The line shown to the user and run, as the provider declared it. */
  line: string;
  host: string;
  command: string;
  args: string[];
  /** Environment the installer reads. Replaces nothing in the daemon's own environment. */
  env: Record<string, string>;
  /** The directory the installer is told to use, when the provider names the variable for it. */
  installDir: string;
}

/** Where Luna keeps the CLIs it installs, one folder per provider. */
export function providerToolsDir(
  provider: AgentProvider,
  env: NodeJS.ProcessEnv = process.env,
): string {
  return path.join(resolveLunaHome(env), "tools", provider);
}

/** The declared line for this platform, or null when the provider has none for it. */
export function installLineFor(
  spec: ProviderInstallSpec,
  platform: NodeJS.Platform,
): string | null {
  return (platform === "win32" ? spec.commands.win32 : spec.commands.posix) ?? null;
}

/**
 * Windows runs the line in PowerShell as a command, which execution policy does not block; other
 * systems run it in `sh`. The installer is told to use Luna's folder and, through the provider's
 * own variables, to leave the system PATH alone.
 */
export function planInstall(input: {
  provider: AgentProvider;
  spec: ProviderInstallSpec;
  platform: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
}): InstallPlan | null {
  const { provider, spec, platform } = input;
  const line = installLineFor(spec, platform);
  if (line === null) return null;
  const env = input.env ?? process.env;
  const installDir = providerToolsDir(provider, env);
  const system32 = `${env.SystemRoot ?? "C:\\Windows"}\\System32`;
  const [command, args] =
    platform === "win32"
      ? [
          `${system32}\\WindowsPowerShell\\v1.0\\powershell.exe`,
          ["-NoProfile", "-NonInteractive", "-Command", line],
        ]
      : ["sh", ["-c", line]];
  return {
    line,
    host: spec.host,
    command,
    args,
    env: {
      ...spec.env,
      ...(spec.installDirEnv ? { [spec.installDirEnv]: installDir } : {}),
    },
    installDir,
  };
}

/**
 * An environment overlay that puts `dir` first on PATH. On Windows the variable may be spelled
 * `Path`, so the existing spelling is kept to avoid two competing entries.
 */
export function pathOverlayWith(
  dir: string,
  base: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
): Record<string, string> {
  const key = Object.keys(base).find((name) => name.toLowerCase() === "path") ?? "PATH";
  const separator = platform === "win32" ? ";" : ":";
  const current = base[key];
  return { [key]: current ? `${dir}${separator}${current}` : dir };
}
