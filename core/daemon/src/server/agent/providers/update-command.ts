import type { ProviderUpdateResult } from "@getluna/plugin/server/provider";
import { spawnProcess } from "../../../utils/spawn.js";
import type { AgentClientUpdateContext } from "../agent-sdk-types.js";
import type { ProviderEnvSpec } from "../provider-launch-config.js";

export interface UpdateCommand {
  command: string;
  args: string[];
  env: ProviderEnvSpec;
  /** Shown when the command exits 0. */
  successMessage: string;
}

/** The success message for a CLI that Luna starts once per agent. */
export function updatedForNewAgents(name: string): string {
  return `${name} is updated. New agents use the new version; running agents keep theirs until restarted.`;
}

/**
 * Runs a CLI's own updater and passes its output through unchanged. Exit code 0 is success;
 * anything else is a failure. Aborting the signal kills the command.
 */
export function runUpdateCommand(
  update: UpdateCommand,
  context: AgentClientUpdateContext,
): Promise<ProviderUpdateResult> {
  const commandLine = [update.command, ...update.args].join(" ");
  context.report({ type: "message", text: `Running ${commandLine}\n` });
  return new Promise((resolve, reject) => {
    const child = spawnProcess(update.command, update.args, {
      ...update.env,
      stdio: ["ignore", "pipe", "pipe"],
      signal: context.signal,
    });
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (text: string) => context.report({ type: "stdout", text }));
    child.stderr?.on("data", (text: string) => context.report({ type: "stderr", text }));
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) resolve({ status: "succeeded", message: update.successMessage });
      else
        resolve({
          status: "failed",
          message:
            code === null
              ? `${commandLine} stopped by ${signal}`
              : `${commandLine} exited with code ${code}`,
        });
    });
  });
}

/**
 * Windows updaters such as Codex's install script extract with `tar`. When Git's `usr\bin` comes
 * before System32 on PATH, they get GNU tar, which reads `C:\...` as a remote host and fails.
 * Putting System32 first makes them use the Windows tar.
 */
export function withWindowsSystemPathFirst(
  spec: ProviderEnvSpec,
  input: { platform: NodeJS.Platform; env: NodeJS.ProcessEnv },
): ProviderEnvSpec {
  if (input.platform !== "win32") return spec;
  const key = Object.keys(input.env).find((name) => name.toLowerCase() === "path") ?? "Path";
  const system32 = `${input.env.SystemRoot ?? "C:\\Windows"}\\System32`;
  const current = input.env[key] ?? "";
  return { ...spec, envOverlay: { ...spec.envOverlay, [key]: `${system32};${current}` } };
}
