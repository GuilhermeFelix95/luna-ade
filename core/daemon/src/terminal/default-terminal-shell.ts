import { win32 } from "node:path";

// Kept apart from terminal.ts so the daemon can resolve the shell without loading node-pty.
export function resolveDefaultTerminalShell(
  options: {
    platform?: NodeJS.Platform;
    env?: NodeJS.ProcessEnv;
  } = {},
): string {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;

  if (platform === "win32") {
    const comSpec = env.ComSpec || env.COMSPEC;
    if (comSpec && win32.basename(comSpec).toLowerCase() !== "cmd.exe") {
      return comSpec;
    }

    const systemRoot = env.SystemRoot || env.WINDIR || "C:\\Windows";
    return win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  }

  return env.SHELL || "/bin/sh";
}
