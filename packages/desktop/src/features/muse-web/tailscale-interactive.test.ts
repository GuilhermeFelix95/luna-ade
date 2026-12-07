import { describe, expect, test } from "vitest";
import { runTailscaleInteractive, withTailscaleSetupTarget } from "./tailscale-interactive.js";

describe("Tailscale interactive setup", () => {
  test("uses a temporary 404-only target and closes it after setup", async () => {
    let targetUrl = "";
    await withTailscaleSetupTarget(async (url) => {
      targetUrl = url;
      expect((await fetch(`${url}/api/muse-connector/admin/status`)).status).toBe(404);
      expect((await fetch(`${url}/api/status`)).status).toBe(404);
    });
    await expect(fetch(targetUrl)).rejects.toThrow();
  });
  test("returns an official authorization URL from stderr", async () => {
    await expect(
      runTailscaleInteractive(process.execPath, [
        "-e",
        "console.error('Enable: https://login.tailscale.com/f/funnel?node=test'); setInterval(() => {}, 1000)",
      ]),
    ).resolves.toBe("https://login.tailscale.com/f/funnel?node=test");
  });
  test("reports spawn failures instead of crashing the desktop", async () => {
    await expect(runTailscaleInteractive("luna-nonexistent-tailscale-binary", [])).rejects.toThrow(
      /ENOENT/,
    );
  });
  test("preserves CLI failure output", async () => {
    await expect(
      runTailscaleInteractive(process.execPath, [
        "-e",
        "console.error('access denied'); process.exit(1)",
      ]),
    ).rejects.toThrow("access denied");
  });
  test("bounds an unresponsive setup process", async () => {
    await expect(
      runTailscaleInteractive(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
        timeoutMs: 100,
      }),
    ).rejects.toThrow("Tempo esgotado");
  });
});
