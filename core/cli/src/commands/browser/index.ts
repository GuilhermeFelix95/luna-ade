import { Command, Option } from "commander";
import { withOutput, type OutputSchema, type SingleResult } from "../../output/index.js";
import { addJsonAndDaemonHostOptions } from "../../utils/command-options.js";
import {
  formatBrowserPayloadText,
  gotoOrOpenTab,
  resolveActiveBrowserId,
  runBrowserAutomation,
  saveBase64File,
  type BrowserCliCommandOptions,
} from "./shared.js";

const browserPayloadSchema: OutputSchema<Record<string, unknown>> = {
  idField: (item) => String((item.result as Record<string, unknown> | undefined)?.browserId ?? ""),
  columns: [],
  renderHuman: (result) => {
    if (result.type !== "single") return "";
    return formatBrowserPayloadText(result.data);
  },
};

function toSingleResult(payload: Record<string, unknown>): SingleResult<Record<string, unknown>> {
  return { type: "single", data: payload, schema: browserPayloadSchema };
}

function addBrowserTargetOptions(cmd: Command, includeTab = true): Command {
  const withBase = cmd
    .option("--workspace <id>", "Workspace ID")
    .option("--cwd <path>", "Working directory")
    .option("--browser-host <id>", "Browser host ID");
  if (includeTab) {
    withBase.option("--tab <browserId>", "Target tab ID (defaults to active tab)");
  }
  return addJsonAndDaemonHostOptions(withBase);
}

export function createBrowserCommand(): Command {
  const browser = new Command("browser").description(
    "Control Luna's embedded browser tabs, snapshots, and automation",
  );

  addBrowserTargetOptions(
    browser.command("tabs").description("List open browser tabs"),
    false,
  ).action(
    withOutput(async (options: BrowserCliCommandOptions, _cmd: Command) =>
      toSingleResult(await runBrowserAutomation(options, { command: "list_tabs", args: {} })),
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("new")
      .description("Open a new browser tab")
      .argument("[url]", "Optional HTTP/HTTPS URL"),
    false,
  ).action(
    withOutput(async (url: string | undefined, options: BrowserCliCommandOptions, _cmd: Command) =>
      toSingleResult(
        await runBrowserAutomation(options, {
          command: "new_tab",
          args: url ? { url } : {},
        }),
      ),
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("goto")
      .description("Navigate the active tab (or open a new tab) to a URL")
      .argument("<url>", "Target HTTP/HTTPS URL"),
  ).action(
    withOutput(async (url: string, options: BrowserCliCommandOptions, _cmd: Command) =>
      toSingleResult(await gotoOrOpenTab(url, options)),
    ),
  );

  for (const nav of [
    { name: "back", command: "back" as const, desc: "Go back in browser history" },
    { name: "forward", command: "forward" as const, desc: "Go forward in browser history" },
    { name: "reload", command: "reload" as const, desc: "Reload the browser tab" },
    { name: "close", command: "close_tab" as const, desc: "Close a browser tab" },
  ]) {
    addBrowserTargetOptions(browser.command(nav.name).description(nav.desc)).action(
      withOutput(async (options: BrowserCliCommandOptions, _cmd: Command) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: nav.command,
            args: { browserId },
          }),
        );
      }),
    );
  }

  addBrowserTargetOptions(
    browser
      .command("snapshot")
      .description("Capture an ARIA snapshot with @e element refs")
      .option("-i, --interactive", "Only include interactive ref elements")
      .option("--delta", "Return diff against previous snapshot")
      .option("--selector <css>", "Scope snapshot to a CSS selector")
      .option("--depth <n>", "Maximum DOM depth", (v) => Number.parseInt(v, 10)),
  ).action(
    withOutput(
      async (
        options: BrowserCliCommandOptions & {
          interactive?: boolean;
          delta?: boolean;
          selector?: string;
          depth?: number;
        },
        _cmd: Command,
      ) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: "snapshot",
            args: {
              browserId,
              ...(options.interactive ? { interactive: true } : {}),
              ...(options.delta ? { delta: true } : {}),
              ...(options.selector ? { selector: options.selector } : {}),
              ...(options.depth !== undefined ? { maxDepth: options.depth } : {}),
            },
          }),
        );
      },
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("screenshot")
      .description("Capture a PNG screenshot")
      .option("--full-page", "Capture full scrollable page")
      .option("--annotate", "Overlay @e ref badges on the screenshot")
      .option("--out <path>", "Write PNG to file"),
  ).action(
    withOutput(
      async (
        options: BrowserCliCommandOptions & {
          fullPage?: boolean;
          annotate?: boolean;
          out?: string;
        },
        _cmd: Command,
      ) => {
        const browserId = await resolveActiveBrowserId(options);
        const payload = await runBrowserAutomation(options, {
          command: "screenshot",
          args: {
            browserId,
            fullPage: Boolean(options.fullPage),
            ...(options.annotate ? { annotate: true } : {}),
          },
        });
        const result = (payload.result ?? {}) as Record<string, unknown>;
        if (options.out && typeof result.dataBase64 === "string") {
          const savedBytes = await saveBase64File(options.out, result.dataBase64);
          result.savedTo = options.out;
          result.savedBytes = savedBytes;
          delete result.dataBase64;
        }
        return toSingleResult(payload);
      },
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("pdf")
      .description("Export browser page as PDF")
      .option("--out <path>", "Write PDF to file"),
  ).action(
    withOutput(async (options: BrowserCliCommandOptions & { out?: string }, _cmd: Command) => {
      const browserId = await resolveActiveBrowserId(options);
      const payload = await runBrowserAutomation(options, {
        command: "pdf",
        args: { browserId },
      });
      const result = (payload.result ?? {}) as Record<string, unknown>;
      if (options.out && typeof result.dataBase64 === "string") {
        const savedBytes = await saveBase64File(options.out, result.dataBase64);
        result.savedTo = options.out;
        result.savedBytes = savedBytes;
        delete result.dataBase64;
      }
      return toSingleResult(payload);
    }),
  );

  addBrowserTargetOptions(
    browser
      .command("click")
      .description("Click an element by @e ref")
      .argument("<ref>", "Element ref (for example @e1)")
      .addOption(new Option("--button <btn>", "Mouse button").choices(["left", "right", "middle"]))
      .option("--double", "Double click"),
  ).action(
    withOutput(
      async (
        ref: string,
        options: BrowserCliCommandOptions & {
          button?: "left" | "right" | "middle";
          double?: boolean;
        },
        _cmd: Command,
      ) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: "click",
            args: {
              browserId,
              ref,
              button: options.button ?? "left",
              doubleClick: Boolean(options.double),
              modifiers: [],
            },
          }),
        );
      },
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("fill")
      .description("Fill an input element by @e ref")
      .argument("<ref>", "Element ref")
      .argument("<value>", "Text value"),
  ).action(
    withOutput(
      async (ref: string, value: string, options: BrowserCliCommandOptions, _cmd: Command) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: "fill",
            args: { browserId, ref, value },
          }),
        );
      },
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("type")
      .description("Type text into the page or a @e ref")
      .argument("<text>", "Text to type")
      .option("--ref <ref>", "Optional element ref"),
  ).action(
    withOutput(
      async (text: string, options: BrowserCliCommandOptions & { ref?: string }, _cmd: Command) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: "type",
            args: { browserId, text, ...(options.ref ? { ref: options.ref } : {}) },
          }),
        );
      },
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("keypress")
      .description("Press a keyboard key")
      .argument("<key>", "Key name (for example Enter, Tab, Escape)")
      .option("--ref <ref>", "Optional element ref"),
  ).action(
    withOutput(
      async (key: string, options: BrowserCliCommandOptions & { ref?: string }, _cmd: Command) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: "keypress",
            args: { browserId, key, ...(options.ref ? { ref: options.ref } : {}) },
          }),
        );
      },
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("select")
      .description("Select an option on a <select> ref")
      .argument("<ref>", "Element ref")
      .argument("<value>", "Option value"),
  ).action(
    withOutput(
      async (ref: string, value: string, options: BrowserCliCommandOptions, _cmd: Command) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: "select",
            args: { browserId, ref, value },
          }),
        );
      },
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("check")
      .description("Check or uncheck a checkbox/radio ref")
      .argument("<ref>", "Element ref")
      .option("--uncheck", "Uncheck instead of checking"),
  ).action(
    withOutput(
      async (
        ref: string,
        options: BrowserCliCommandOptions & { uncheck?: boolean },
        _cmd: Command,
      ) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: "check",
            args: { browserId, ref, checked: !options.uncheck },
          }),
        );
      },
    ),
  );

  for (const refCmd of [
    { name: "focus", command: "focus" as const, desc: "Focus an element by @e ref" },
    { name: "hover", command: "hover" as const, desc: "Hover an element by @e ref" },
  ]) {
    addBrowserTargetOptions(
      browser.command(refCmd.name).description(refCmd.desc).argument("<ref>", "Element ref"),
    ).action(
      withOutput(async (ref: string, options: BrowserCliCommandOptions, _cmd: Command) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: refCmd.command,
            args: { browserId, ref },
          }),
        );
      }),
    );
  }

  addBrowserTargetOptions(
    browser
      .command("scroll")
      .description("Scroll the page or a ref element")
      .option("--ref <ref>", "Optional element ref")
      .option("--dx <n>", "Horizontal delta", (v) => Number(v), 0)
      .option("--dy <n>", "Vertical delta", (v) => Number(v), 400),
  ).action(
    withOutput(
      async (
        options: BrowserCliCommandOptions & { ref?: string; dx?: number; dy?: number },
        _cmd: Command,
      ) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: "scroll",
            args: {
              browserId,
              deltaX: options.dx ?? 0,
              deltaY: options.dy ?? 400,
              ...(options.ref ? { ref: options.ref } : {}),
            },
          }),
        );
      },
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("wait")
      .description("Wait for text or URL match")
      .option("--text <text>", "Text to wait for")
      .option("--url <url>", "URL substring to wait for")
      .option("--timeout <ms>", "Timeout in ms", (v) => Number.parseInt(v, 10)),
  ).action(
    withOutput(
      async (
        options: BrowserCliCommandOptions & { text?: string; url?: string; timeout?: number },
        _cmd: Command,
      ) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: "wait",
            args: {
              browserId,
              ...(options.text ? { text: options.text } : {}),
              ...(options.url ? { url: options.url } : {}),
              ...(options.timeout ? { timeoutMs: options.timeout } : {}),
            },
          }),
        );
      },
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("eval")
      .description("Evaluate a JavaScript function in the browser tab")
      .argument("<function>", "JavaScript function source, e.g. '() => document.title'")
      .option("--ref <ref>", "Optional element ref passed as first argument"),
  ).action(
    withOutput(
      async (
        fnSource: string,
        options: BrowserCliCommandOptions & { ref?: string },
        _cmd: Command,
      ) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: "evaluate",
            args: {
              browserId,
              function: fnSource,
              ...(options.ref ? { ref: options.ref } : {}),
            },
          }),
        );
      },
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("console")
      .description("Read browser console messages")
      .option("--level <level>", "Filter by console level")
      .option("--limit <n>", "Max entries", (v) => Number.parseInt(v, 10), 50),
  ).action(
    withOutput(
      async (
        options: BrowserCliCommandOptions & { level?: string; limit?: number },
        _cmd: Command,
      ) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: "logs",
            args: {
              browserId,
              kind: "console",
              maxEntries: options.limit ?? 50,
              ...(options.level ? { level: options.level } : {}),
            },
          }),
        );
      },
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("network")
      .description("Read browser network performance entries")
      .option("--url <pattern>", "Filter by URL substring")
      .option("--limit <n>", "Max entries", (v) => Number.parseInt(v, 10), 50),
  ).action(
    withOutput(
      async (
        options: BrowserCliCommandOptions & { url?: string; limit?: number },
        _cmd: Command,
      ) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: "logs",
            args: {
              browserId,
              kind: "network",
              maxEntries: options.limit ?? 50,
              ...(options.url ? { urlPattern: options.url } : {}),
            },
          }),
        );
      },
    ),
  );

  addBrowserTargetOptions(
    browser
      .command("cookie")
      .description("Get, set, or clear cookies for the tab's active profile session")
      .addOption(
        new Option("--action <action>", "Cookie action")
          .choices(["get", "set", "clear"])
          .default("get"),
      )
      .option("--url <url>", "Target URL")
      .option("--name <name>", "Cookie name (for set)")
      .option("--value <value>", "Cookie value (for set)"),
  ).action(
    withOutput(
      async (
        options: BrowserCliCommandOptions & {
          action?: "get" | "set" | "clear";
          url?: string;
          name?: string;
          value?: string;
        },
        _cmd: Command,
      ) => {
        const browserId = await resolveActiveBrowserId(options);
        return toSingleResult(
          await runBrowserAutomation(options, {
            command: "cookies",
            args: {
              browserId,
              action: options.action ?? "get",
              ...(options.url ? { url: options.url } : {}),
              ...(options.name ? { name: options.name } : {}),
              ...(options.value !== undefined ? { value: options.value } : {}),
            },
          }),
        );
      },
    ),
  );

  return browser;
}
