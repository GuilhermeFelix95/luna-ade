import { writeFile } from "node:fs/promises";
import type { BrowserAutomationCommand } from "@getluna/protocol/browser-automation/rpc-schemas";
import type { CommandError, CommandOptions } from "../../output/index.js";
import { connectToDaemon, getDaemonHost } from "../../utils/client.js";

export interface BrowserCliCommandOptions extends CommandOptions {
  host?: string;
  workspace?: string;
  cwd?: string;
  browserHost?: string;
  tab?: string;
}

export async function resolveActiveBrowserId(options: BrowserCliCommandOptions): Promise<string> {
  if (options.tab) {
    return options.tab;
  }
  const payload = await runBrowserAutomation(options, { command: "list_tabs", args: {} });
  const result = (payload.result ?? {}) as {
    tabs?: Array<{ browserId?: string; isActive?: boolean }>;
  };
  const tabs = result.tabs ?? [];
  const active = tabs.find((t) => t.isActive && t.browserId) ?? tabs.find((t) => t.browserId);
  if (!active?.browserId) {
    const error: CommandError = {
      code: "BROWSER_NO_TAB",
      message:
        "No open browser tabs found. Run `luna browser goto <url>` or `luna browser new <url>` first.",
    };
    throw error;
  }
  return active.browserId;
}

export async function gotoOrOpenTab(
  url: string,
  options: BrowserCliCommandOptions,
): Promise<Record<string, unknown>> {
  if (options.tab) {
    return runBrowserAutomation(options, {
      command: "navigate",
      args: { browserId: options.tab, url },
    });
  }
  const listPayload = await runBrowserAutomation(options, { command: "list_tabs", args: {} });
  const result = (listPayload.result ?? {}) as {
    tabs?: Array<{ browserId?: string; isActive?: boolean }>;
  };
  const tabs = result.tabs ?? [];
  const active = tabs.find((t) => t.isActive && t.browserId) ?? tabs.find((t) => t.browserId);
  if (!active?.browserId) {
    return runBrowserAutomation(options, { command: "new_tab", args: { url } });
  }
  return runBrowserAutomation(options, {
    command: "navigate",
    args: { browserId: active.browserId, url },
  });
}

export async function runBrowserAutomation(
  options: BrowserCliCommandOptions,
  command: BrowserAutomationCommand,
): Promise<Record<string, unknown>> {
  const daemonHost = getDaemonHost({ target: options.daemonTarget });
  let client: Awaited<ReturnType<typeof connectToDaemon>>;
  try {
    client = await connectToDaemon({ target: options.daemonTarget });
  } catch (err) {
    if (err && typeof err === "object" && "code" in err) throw err;
    const message = err instanceof Error ? err.message : String(err);
    const error: CommandError = {
      code: "DAEMON_NOT_RUNNING",
      message: `Cannot connect to daemon at ${daemonHost}: ${message}`,
      details: "Start the daemon with: luna daemon start",
    };
    throw error;
  }

  try {
    const payload = await client.executeBrowserCommand({
      command,
      cwd: options.cwd ?? process.cwd(),
      ...(options.workspace ? { workspaceId: options.workspace } : {}),
      ...(options.browserHost ? { browserHostId: options.browserHost } : {}),
    });
    if (payload.ok !== true) {
      const errObj = (payload.error ?? {}) as { code?: string; message?: string };
      const error: CommandError = {
        code: errObj.code ?? "BROWSER_COMMAND_FAILED",
        message: errObj.message ?? "Browser command failed",
      };
      throw error;
    }
    return payload;
  } finally {
    await client.close().catch(() => {});
  }
}

export async function saveBase64File(outPath: string, base64: string): Promise<number> {
  const bytes = Buffer.from(base64, "base64");
  await writeFile(outPath, bytes);
  return bytes.byteLength;
}

function formatLogsText(result: Record<string, unknown>): string {
  const consoleEntries = (result.console as Array<Record<string, unknown>>) ?? [];
  const networkEntries = (result.network as Array<Record<string, unknown>>) ?? [];
  const lines = [
    ...consoleEntries.map(
      (c) => `[console:${String(c.level ?? "log")}] ${String(c.message ?? "")}`,
    ),
    ...networkEntries.map(
      (n) =>
        `[network:${String(n.status ?? "-")}] ${String(n.method ?? "GET")} ${String(n.url ?? "")}`,
    ),
  ];
  return lines.length > 0 ? lines.join("\n") : "No logs.";
}

function formatCookiesText(result: Record<string, unknown>): string {
  if (result.action === "clear") {
    return `Cleared ${String(result.clearedCount ?? 0)} cookie(s).`;
  }
  if (result.action !== "get") {
    return "Cookie updated.";
  }
  const cookies = (result.cookies as Array<Record<string, unknown>>) ?? [];
  if (cookies.length === 0) return "No cookies.";
  return cookies
    .map((c) => `${String(c.name)}=${String(c.value)} (${String(c.domain)}${String(c.path)})`)
    .join("\n");
}

function formatTabsText(result: Record<string, unknown>): string {
  const tabs = (result.tabs as Array<Record<string, unknown>>) ?? [];
  if (tabs.length === 0) return "No open browser tabs.";
  return tabs
    .map(
      (tab) =>
        `${String(tab.browserId)}  ${tab.isActive ? "*" : " "}  ${String(tab.title || "Untitled")}  ${String(tab.url ?? "")}`,
    )
    .join("\n");
}

export function formatBrowserPayloadText(payload: Record<string, unknown>): string {
  const result = (payload.result ?? {}) as Record<string, unknown>;
  const effects = payload.effects as
    | { url?: string; title?: string; urlChanged?: boolean; titleChanged?: boolean }
    | undefined;
  const cmd = String(result.command ?? "");

  let base: string;
  if (cmd === "snapshot") {
    base = [
      `URL: ${String(result.url ?? "")}`,
      `Title: ${String(result.title ?? "")}`,
      "",
      String(result.snapshot ?? ""),
    ].join("\n");
  } else if (cmd === "list_tabs") {
    base = formatTabsText(result);
  } else if (cmd === "evaluate") {
    base = String(result.resultJson ?? "");
  } else if (cmd === "logs") {
    base = formatLogsText(result);
  } else if (cmd === "cookies") {
    base = formatCookiesText(result);
  } else {
    base = JSON.stringify(result, null, 2);
  }

  if (effects && (effects.urlChanged || effects.titleChanged)) {
    return `${base}\n[effects] url=${String(effects.url ?? "")} title=${String(effects.title ?? "")}`;
  }
  return base;
}
