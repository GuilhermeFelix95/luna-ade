import { describe, expect, test } from "vitest";
import { daemonLaunchEnvironment } from "./config-environment.js";

describe("daemonLaunchEnvironment AppImage sanitization", () => {
  const appDir = "/tmp/.mount_Luna-abcdef";

  test("strips AppImage runtime variables in both managed and deployment modes", () => {
    const inputEnv: NodeJS.ProcessEnv = {
      APPIMAGE: "/home/user/app/Luna-x86_64.AppImage",
      APPDIR: appDir,
      ARGV0: "/home/user/app/Luna-x86_64.AppImage",
      OWD: "/home/user",
      APPIMAGE_LIBRARY_PATH: `${appDir}/usr/lib`,
      PATH: `${appDir}:${appDir}/usr/sbin:/usr/local/bin:/usr/bin`,
      LD_LIBRARY_PATH: `${appDir}/usr/lib:/opt/lib`,
      XDG_DATA_DIRS: `${appDir}/usr/share:/usr/local/share`,
      GSETTINGS_SCHEMA_DIR: `${appDir}/usr/share/glib-2.0/schemas`,
      LUNA_LOG_LEVEL: "debug",
    };

    for (const mode of ["managed", "deployment"] as const) {
      const result = daemonLaunchEnvironment({
        env: inputEnv,
        home: "/home/user/.luna",
        mode,
        desktopManaged: mode === "managed",
        platform: "linux",
      });

      expect("APPIMAGE" in result).toBe(false);
      expect("APPDIR" in result).toBe(false);
      expect("ARGV0" in result).toBe(false);
      expect("OWD" in result).toBe(false);
      expect("APPIMAGE_LIBRARY_PATH" in result).toBe(false);
      expect(result.PATH).toBe("/usr/local/bin:/usr/bin");
      expect(result.LD_LIBRARY_PATH).toBe("/opt/lib");
      expect(result.XDG_DATA_DIRS).toBe("/usr/local/share");
      expect("GSETTINGS_SCHEMA_DIR" in result).toBe(false);
      expect(result.LUNA_HOME).toBe("/home/user/.luna");
      if (mode === "managed") {
        expect(result.LUNA_DESKTOP_MANAGED).toBe("1");
        expect(result.LUNA_LOG_LEVEL).toBeUndefined();
      } else {
        expect(result.LUNA_DESKTOP_MANAGED).toBeUndefined();
        expect(result.LUNA_LOG_LEVEL).toBe("debug");
      }
    }
  });

  test("preserves user ARGV0 without APPIMAGE or APPDIR", () => {
    const result = daemonLaunchEnvironment({
      env: {
        ARGV0: "/usr/local/bin/custom-wrapper",
        PATH: "/usr/bin",
      },
      home: "/home/user/.luna",
      mode: "managed",
      platform: "linux",
    });

    expect(result.ARGV0).toBe("/usr/local/bin/custom-wrapper");
    expect(result.PATH).toBe("/usr/bin");
  });

  test("managed launches keep LUNA_LISTEN so a Luna-owned port override reaches the daemon", () => {
    const result = daemonLaunchEnvironment({
      env: { LUNA_LISTEN: "127.0.0.1:0", LUNA_LOG_LEVEL: "debug" },
      home: "C:\\Users\\user\\.luna",
      mode: "managed",
      desktopManaged: true,
      platform: "win32",
    });

    expect(result.LUNA_LISTEN).toBe("127.0.0.1:0");
    expect(result.LUNA_LOG_LEVEL).toBeUndefined();
  });

  test("is a no-op on non-Linux platforms", () => {
    const darwinAppDir = "/tmp/.mount_Luna-darwin";
    const result = daemonLaunchEnvironment({
      env: {
        APPIMAGE: "/Applications/Luna.AppImage",
        APPDIR: darwinAppDir,
        ARGV0: "/Applications/Luna.AppImage",
        PATH: `${darwinAppDir}:/usr/bin`,
      },
      home: "/Users/me/.luna",
      mode: "managed",
      platform: "darwin",
    });

    expect(result.APPIMAGE).toBe("/Applications/Luna.AppImage");
    expect(result.APPDIR).toBe(darwinAppDir);
    expect(result.ARGV0).toBe("/Applications/Luna.AppImage");
    expect(result.PATH).toBe(`${darwinAppDir}:/usr/bin`);
  });
});
