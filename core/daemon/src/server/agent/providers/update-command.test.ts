import { describe, expect, it } from "vitest";
import { withWindowsSystemPathFirst } from "./update-command.js";

describe("withWindowsSystemPathFirst", () => {
  const spec = { envOverlay: {} };

  it("puts System32 ahead of Git's tools on Windows, keeping the PATH key's case", () => {
    const result = withWindowsSystemPathFirst(spec, {
      platform: "win32",
      env: { Path: "C:\\Git\\usr\\bin;C:\\x", SystemRoot: "C:\\Windows" },
    });
    expect(result.envOverlay.Path).toBe("C:\\Windows\\System32;C:\\Git\\usr\\bin;C:\\x");
  });

  it("leaves other platforms alone", () => {
    expect(withWindowsSystemPathFirst(spec, { platform: "linux", env: { PATH: "/usr/bin" } })).toBe(
      spec,
    );
  });
});
