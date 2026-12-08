import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migrationDocPath = fileURLToPath(
  new URL("../../../public-docs/plugins/migration.md", import.meta.url),
);

describe("plugin runtime-entry migration guide", () => {
  it.skipIf(!existsSync(migrationDocPath))("maps every client registration method", async () => {
    const contracts = await readFile(new URL("./client/contracts.ts", import.meta.url), "utf8");
    const context = /export interface PluginClientContext[^{]*{([\s\S]*?)\n}/.exec(contracts)?.[1];
    if (!context) throw new Error("PluginClientContext was not found");
    const methods = [...context.matchAll(/^\s+(add[A-Z]\w*)\(/gm)].map((match) => match[1]);
    const migration = await readFile(migrationDocPath, "utf8");
    const table = migration.slice(
      migration.indexOf("| Old registration and location"),
      migration.indexOf("## 4. Separate imports"),
    );

    expect(methods).not.toEqual([]);
    for (const method of methods) expect(table).toContain(`client.${method}(`);
  });
});
