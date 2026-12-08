import { $, ProcessPromise, usePowerShell as configurePowerShell } from "zx";
import { join } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const cliHome = mkdtempSync(join(tmpdir(), "luna-test-cli-os-home-"));
process.once("exit", () => rmSync(cliHome, { recursive: true, force: true }));

const CLI_ENTRY = join(import.meta.dirname, "..", "..", "dist", "index.js");

if (process.platform === "win32") configurePowerShell();

export function runLocalLuna(
  args: string[],
  env: NodeJS.ProcessEnv = {},
  cwd = process.cwd(),
): ProcessPromise {
  $.verbose = false;
  const run = $({
    cwd,
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(([key]) => !key.startsWith("LUNA_")),
      ),
      ...env,
      HOME: cliHome,
      USERPROFILE: cliHome,
    },
  });
  return process.platform === "win32"
    ? run`& ${process.execPath} ${CLI_ENTRY} ${args}`.nothrow()
    : run`${process.execPath} ${CLI_ENTRY} ${args}`.nothrow();
}
