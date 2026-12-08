import { test } from "../../../apps/ui/e2e/support/fixtures";
import { gotoAppShell, openSettings } from "../../../apps/ui/e2e/support/helpers/app";
import { getServerId } from "../../../apps/ui/e2e/support/helpers/server-id";
import { expectLocalHostEntryFirst } from "../../../apps/ui/e2e/support/helpers/settings";

test("sidebar pins the local desktop daemon host first", async ({ page }) => {
  const serverId = getServerId();

  await page.addInitScript((localServerId) => {
    (window as unknown as { lunaDesktop: unknown }).lunaDesktop = {
      platform: "darwin",
      invoke: async (command: string) => {
        if (command === "desktop_daemon_status") {
          return {
            serverId: localServerId,
            status: "running",
            listen: null,
            hostname: null,
            pid: null,
            home: "",
            version: null,
            desktopManaged: true,
            error: null,
          };
        }
        if (command === "get_desktop_settings") {
          return {
            releaseChannel: "stable",
            daemon: { manageBuiltInDaemon: false, keepRunningAfterQuit: true },
          };
        }
        return null;
      },
      getPendingOpenProject: async () => null,
      events: { on: async () => () => undefined },
    };
  }, serverId);

  await gotoAppShell(page);
  await openSettings(page);
  await expectLocalHostEntryFirst(page, serverId);
});
