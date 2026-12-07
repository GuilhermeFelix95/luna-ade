import { parseHostTarget } from "@getluna/protocol/host-target";
import { resolveLunaHome } from "@getluna/server/daemon-files";

export type DaemonTarget = { kind: "instance"; home: string } | { kind: "endpoint"; host: string };

export function selectDaemonTarget(
  options: { home?: string; host?: string },
  env: NodeJS.ProcessEnv = process.env,
  localOnly = false,
): DaemonTarget {
  for (const key of ["home", "host"] as const) {
    if (options[key] !== undefined && !options[key]!.trim())
      throw { code: "TARGET_INVALID", message: `--${key} requires a non-empty value.` };
  }
  if (options.home !== undefined && options.host !== undefined)
    throw { code: "TARGET_AMBIGUOUS", message: "Choose either --home or --host, not both." };
  if (localOnly) {
    if (options.host !== undefined)
      throw {
        code: "LOCAL_OPERATION",
        message: "This is a local operation; use --home. --host is not supported.",
      };
    return {
      kind: "instance",
      home: resolveLunaHome({ LUNA_HOME: options.home ?? env.LUNA_HOME }),
    };
  }
  if (options.home !== undefined)
    return { kind: "instance", home: resolveLunaHome({ LUNA_HOME: options.home }) };
  if (options.host !== undefined) return { kind: "endpoint", host: options.host };
  if (env.LUNA_HOME && env.LUNA_HOST)
    throw {
      code: "TARGET_AMBIGUOUS",
      message: "LUNA_HOME and LUNA_HOST are both set. Choose --home or --host explicitly.",
    };
  if (env.LUNA_HOST) return { kind: "endpoint", host: env.LUNA_HOST };
  return { kind: "instance", home: resolveLunaHome({ LUNA_HOME: env.LUNA_HOME }) };
}

export function describeDaemonTarget(target: DaemonTarget): string {
  if (target.kind === "instance") return `home ${target.home}`;
  try {
    const input = target.host.trim();
    const parsed = parseHostTarget(input);
    // Discovery descriptions are display text; command hints must preserve the address syntax.
    if (parsed.kind === "ssh" || (!parsed.socketPath && input.includes("://"))) {
      const url = new URL(input);
      if (decodeURIComponent(url.username).includes(":")) url.username = "REDACTED";
      for (const key of new Set(url.searchParams.keys())) {
        const routingOption =
          (parsed.kind === "ssh" && key === "daemonPort") ||
          (key === "ssl" &&
            url.searchParams.getAll(key).every((value) => value === "true" || value === "false"));
        if (!routingOption) url.searchParams.set(key, "REDACTED");
      }
      return url.toString();
    }
    // URL fragments can carry credentials, so never include them in display text.
    return parsed.kind === "socket" && !input.includes("://")
      ? input
      : parsed.description;
  } catch {
    return "<invalid endpoint>";
  }
}
