import path from "node:path";
import { describe, expect, it } from "vitest";
import { installLineFor, pathOverlayWith, planInstall, providerToolsDir } from "./install-plan.js";

const spec = {
  host: "dev.meta.ai",
  commands: {
    win32: "irm https://dev.meta.ai/install.ps1 | iex",
    posix: "curl -fsSL https://dev.meta.ai/install.sh | bash",
  },
  env: { MUSE_NO_MODIFY_PATH: "1" },
  installDirEnv: "MUSE_INSTALL_DIR",
};
const env = { LUNA_HOME: path.resolve("/tmp/luna-home"), SystemRoot: "C:\\Windows" };

describe("planInstall", () => {
  it("runs the declared line in PowerShell on Windows, without an execution-policy flag", () => {
    const plan = planInstall({ provider: "muse", spec, platform: "win32", env });
    expect(plan?.command).toBe("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    expect(plan?.args).toEqual(["-NoProfile", "-NonInteractive", "-Command", spec.commands.win32]);
    expect(plan?.args.join(" ")).not.toMatch(/executionpolicy/i);
  });

  it("runs the declared line in sh elsewhere", () => {
    const plan = planInstall({ provider: "muse", spec, platform: "linux", env });
    expect(plan).toMatchObject({ command: "sh", args: ["-c", spec.commands.posix] });
  });

  it("points the installer at Luna's folder and keeps the system PATH untouched", () => {
    const plan = planInstall({ provider: "muse", spec, platform: "win32", env });
    expect(plan?.installDir).toBe(providerToolsDir("muse", env));
    expect(plan?.env).toEqual({ MUSE_NO_MODIFY_PATH: "1", MUSE_INSTALL_DIR: plan?.installDir });
  });

  it("has no plan for a platform the provider declared nothing for", () => {
    const windowsOnly = { host: "x.test", commands: { win32: "irm https://x.test/i.ps1 | iex" } };
    expect(installLineFor(windowsOnly, "darwin")).toBeNull();
    expect(
      planInstall({ provider: "muse", spec: windowsOnly, platform: "darwin", env }),
    ).toBeNull();
  });
});

describe("pathOverlayWith", () => {
  it("keeps the spelling of an existing Path on Windows so no second entry competes", () => {
    expect(pathOverlayWith("C:\\tools\\muse", { Path: "C:\\Windows" }, "win32")).toEqual({
      Path: "C:\\tools\\muse;C:\\Windows",
    });
  });

  it("starts a PATH when there is none", () => {
    expect(pathOverlayWith("/t/muse", {}, "linux")).toEqual({ PATH: "/t/muse" });
  });
});
