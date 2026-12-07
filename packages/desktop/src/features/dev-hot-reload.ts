import type { BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";

const IGNORED_FILE_PATTERN = /\.(test|spec)\.[cm]?[jt]sx?$/i;
const RELOAD_DEBOUNCE_MS = 250;

function resolveAppSrcDir(): string {
  const devRoot = process.env.LUNA_DEV_ROOT?.trim();
  if (devRoot) {
    return path.join(devRoot, "packages", "app", "src");
  }
  return path.resolve(__dirname, "..", "..", "..", "app", "src");
}

/**
 * Watches `apps/ui/src` in dev mode and reloads the Electron renderer when source files
 * change so Unistyles and layout edits appear immediately without restarting the app.
 */
export function installDevRendererHotReload(win: BrowserWindow): void {
  if (process.env.LUNA_DEV_HOT_RELOAD === "0") {
    return;
  }
  const appSrcDir = resolveAppSrcDir();
  if (!fs.existsSync(appSrcDir)) {
    return;
  }

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let watcher: fs.FSWatcher | null = null;

  const scheduleReload = () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (!win.isDestroyed()) {
        win.webContents.reloadIgnoringCache();
      }
    }, RELOAD_DEBOUNCE_MS);
  };

  try {
    watcher = fs.watch(appSrcDir, { recursive: true }, (_eventType, filename) => {
      if (typeof filename === "string" && IGNORED_FILE_PATTERN.test(filename)) {
        return;
      }
      scheduleReload();
    });
  } catch {
    return;
  }

  win.on("closed", () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    watcher?.close();
    watcher = null;
  });
}
