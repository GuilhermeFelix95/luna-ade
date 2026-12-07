// Bundles @getluna/cli into thin ESM entrypoints plus lazy code-split command chunks.
// Keeps @getluna/server/daemon-files bundled for zero-Zod thin RPC startup while leaving
// @getluna/server and its heavy subpaths external so daemon spawning and heavy commands
// resolve from the installed @getluna/server package.

import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));
const outDir = path.join(packageRoot, "dist");
const pkg = JSON.parse(await readFile(path.join(packageRoot, "package.json"), "utf8"));

const externalServerExceptDaemonFiles = {
  name: "external-server-except-daemon-files",
  setup(buildContext) {
    buildContext.onResolve({ filter: /^@getluna\/server(\/.*)?$/ }, (args) => {
      if (args.path === "@getluna/server/daemon-files") {
        return null;
      }
      return { path: args.path, external: true };
    });
  },
};

await rm(outDir, { recursive: true, force: true });

await build({
  entryPoints: {
    index: path.join(packageRoot, "src/index.ts"),
    // Electron imports runCli to supply its own argv and handle the exit code.
    run: path.join(packageRoot, "src/run.ts"),
  },
  outdir: outDir,
  bundle: true,
  splitting: true,
  format: "esm",
  minify: true,
  platform: "node",
  target: "node22",
  chunkNames: "chunks/[name]-[hash]",
  define: {
    __LUNA_CLI_VERSION__: JSON.stringify(pkg.version),
  },
  external: [
    // Optional native addons probed by `ws` at runtime.
    "bufferutil",
    "utf-8-validate",
  ],
  plugins: [externalServerExceptDaemonFiles],
  // Bundled CommonJS dependencies (`commander`, `ws`) call require() for Node built-ins.
  banner: {
    js: 'import { createRequire as __lunaCliCreateRequire } from "node:module"; const require = __lunaCliCreateRequire(import.meta.url);',
  },
  logLevel: "warning",
});
