import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

test(
  "recompiles changes and restarts Electron after a successful build",
  { timeout: 30000 },
  async () => {
    const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    // Keeping the fixture under the workspace lets the copy resolve TypeScript from node_modules.
    await mkdir(path.join(desktop, ".dev"), { recursive: true });
    const fixture = await mkdtemp(path.join(desktop, ".dev", "watch-test-"));
    try {
      await mkdir(path.join(fixture, "scripts"));
      await mkdir(path.join(fixture, "src"));
      await mkdir(path.join(fixture, "node_modules", "electron"), { recursive: true });
      await writeFile(
        path.join(fixture, "node_modules", "electron", "index.js"),
        "module.exports = process.execPath;\n",
      );
      await writeFile(path.join(fixture, "index.js"), "setTimeout(() => process.exit(0), 4000);\n");
      await writeFile(
        path.join(fixture, "tsconfig.json"),
        JSON.stringify({
          compilerOptions: { outDir: "dist", skipLibCheck: true, types: [] },
          include: ["src"],
        }),
      );
      const source = path.join(fixture, "src", "main.ts");
      await writeFile(source, "export const value = 1;\n");
      await writeFile(
        path.join(fixture, "scripts", "watch-electron.mjs"),
        await readFile(new URL("./watch-electron.mjs", import.meta.url)),
      );

      const runner = spawn(
        process.execPath,
        [path.join(fixture, "scripts", "watch-electron.mjs")],
        { stdio: ["ignore", "pipe", "pipe"] },
      );
      let output = "";
      let changed = false;
      runner.stdout.on("data", (chunk) => {
        output += chunk;
        if (!changed && output.includes("Iniciando Electron")) {
          changed = true;
          void writeFile(source, "export const value = 2;\n");
        }
      });
      runner.stderr.on("data", (chunk) => {
        output += chunk;
      });
      const code = await new Promise((resolve, reject) => {
        runner.on("error", reject);
        runner.on("exit", resolve);
      });
      assert.equal(code, 0, output);
      assert.equal((output.match(/Iniciando Electron/g) ?? []).length, 2, output);
      assert.match(output, /reiniciando Electron/);
      assert.match(await readFile(path.join(fixture, "dist", "main.js"), "utf8"), /value = 2/);
    } finally {
      await rm(fixture, { recursive: true, force: true });
    }
  },
);
