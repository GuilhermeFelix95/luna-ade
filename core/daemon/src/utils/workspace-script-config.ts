import type { LunaConfig } from "@getluna/protocol/luna-config-schema";

export type ScriptConfig =
  | { type?: undefined; command: string; port?: undefined }
  | { type: "service"; command: string; port?: number };

export function isServiceScript(
  config: ScriptConfig,
): config is Extract<ScriptConfig, { type: "service" }> {
  return config.type === "service";
}

export function getScriptConfigs(config: LunaConfig | null): Map<string, ScriptConfig> {
  const result = new Map<string, ScriptConfig>();
  for (const [name, entry] of Object.entries(config?.scripts ?? {})) {
    if (typeof entry.command !== "string" || !entry.command.trim()) continue;
    const command = entry.command.trim();
    if (entry.type === "service") {
      result.set(name, {
        type: "service",
        command,
        ...(typeof entry.port === "number" && Number.isFinite(entry.port)
          ? { port: entry.port }
          : {}),
      });
    } else {
      result.set(name, { command });
    }
  }
  return result;
}
