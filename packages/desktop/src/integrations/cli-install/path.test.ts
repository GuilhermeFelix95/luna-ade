import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import path from "node:path";
import { resolveCliInstallSourcePath, resolveCliShimPath } from "./path";

describe("cli-install-path", () => {
  it("uses the bundled shim for packaged macOS installs", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "darwin",
        isPackaged: true,
        executablePath: "/Applications/Luna.app/Contents/MacOS/Luna",
        shimPath: "/Applications/Luna.app/Contents/Resources/bin/luna",
      }),
    ).toBe("/Applications/Luna.app/Contents/Resources/bin/luna");
  });

  it("prefers the original AppImage path on linux", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "linux",
        isPackaged: true,
        executablePath: "/tmp/.mount_luna123/luna",
        shimPath: "/tmp/.mount_luna123/resources/bin/luna",
        appImagePath: "/home/user/Applications/Luna.AppImage",
      }),
    ).toBe("/home/user/Applications/Luna.AppImage");
  });

  it("uses the bundled shim for packaged linux installs outside an AppImage", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "linux",
        isPackaged: true,
        executablePath: "/opt/Luna/Luna",
        shimPath: "/opt/Luna/resources/bin/luna",
      }),
    ).toBe("/opt/Luna/resources/bin/luna");
  });

  it("falls back to the shim on windows and in development", () => {
    expect(
      resolveCliInstallSourcePath({
        platform: "win32",
        isPackaged: true,
        executablePath: "C:\\Users\\user\\AppData\\Local\\Programs\\Luna\\Luna.exe",
        shimPath: "C:\\Users\\user\\AppData\\Local\\Programs\\Luna\\resources\\bin\\luna.cmd",
      }),
    ).toBe("C:\\Users\\user\\AppData\\Local\\Programs\\Luna\\resources\\bin\\luna.cmd");

    expect(
      resolveCliInstallSourcePath({
        platform: "linux",
        isPackaged: false,
        executablePath: "/opt/Luna/luna",
        shimPath: "/opt/Luna/resources/bin/luna",
      }),
    ).toBe("/opt/Luna/resources/bin/luna");
  });
});

describe("CLI executable selection", () => {
  const resolveWorkspaceCli = () =>
    createRequire(import.meta.url).resolve("@getluna/cli/bin/luna");

  it("uses the workspace CLI for an unpackaged Electron launcher", () => {
    expect(
      resolveCliShimPath({
        platform: "linux",
        isPackaged: false,
        executablePath: "/nix/store/electron/bin/electron",
        resolveWorkspaceCli,
      }),
    ).toBe(resolveWorkspaceCli());
  });

  it("uses the application shim for a packaged launcher", () => {
    expect(
      resolveCliShimPath({
        platform: "linux",
        isPackaged: true,
        executablePath: "/opt/Luna/luna",
        resolveWorkspaceCli,
      }),
    ).toBe(path.join("/opt/Luna", "resources", "bin", "luna"));
    expect(
      resolveCliShimPath({
        platform: "darwin",
        isPackaged: true,
        executablePath: "/Applications/Luna.app/Contents/MacOS/Luna",
        resolveWorkspaceCli,
      }),
    ).toBe(path.join("/Applications/Luna.app", "Contents", "Resources", "bin", "luna"));
  });
});
