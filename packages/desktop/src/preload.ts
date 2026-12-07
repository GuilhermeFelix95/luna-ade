import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { BrowserKeyboardPolicy } from "./features/browser-keyboard/index.js";
import type { HostTransportSpec } from "@getluna/protocol/host-target";
import type { BrowserProxyStatusSnapshot } from "./features/browser-proxy/index.js";
import type { DesktopWindowChromeMode } from "./window/chrome.js";

// This preload runs in Electron's sandbox and is tsc-compiled (not bundled), so it MUST
// NOT emit any runtime module load other than "electron" — a require() of a local or
// third-party module throws and aborts the preload before exposeInMainWorld runs, leaving
// window.lunaDesktop undefined (the 0.1.108 regression, #2103). Keep this literal in sync
// with LUNA_BROWSER_PROFILE_PARTITION in features/browser-profile.ts; preload-sandbox.test.ts
// guards both the no-local-import rule and this drift. Type-only imports are fine (erased at emit).
const LUNA_BROWSER_PROFILE_PARTITION = "persist:luna-browser";

type EventHandler = (payload: unknown) => void;

function readArgValue(prefix: string): string | undefined {
  return process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length);
}

function readWindowChromeMode(): DesktopWindowChromeMode {
  const prefix = "--luna-window-chrome-mode=";
  const value = process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length);
  if (value === "native-mac" || value === "custom-windows" || value === "custom-linux") {
    return value;
  }
  // COMPAT(windowChromeMode): added in v0.5.3; remove after 2026-11-25.
  if (process.platform === "darwin") return "native-mac";
  return process.platform === "linux" ? "custom-linux" : "custom-windows";
}

interface AttachedBrowserRegistration {
  partition: string;
  browserId: string;
  workspaceId: string;
  webContentsId: number;
}

contextBridge.exposeInMainWorld("lunaDesktop", {
  platform: process.platform,
  windowChromeMode: readWindowChromeMode(),
  browserHostLabel: readArgValue("--luna-browser-host-label="),
  browserHostInstanceId: readArgValue("--luna-browser-host-instance-id="),
  invoke: (command: string, args?: Record<string, unknown>) =>
    ipcRenderer.invoke("luna:invoke", command, args),
  getPendingOpenProject: () =>
    ipcRenderer.invoke("luna:get-pending-open-project") as Promise<string | null>,
  agentNavigation: {
    ready: () =>
      ipcRenderer.invoke("luna:agent-navigation:ready") as Promise<{
        serverId: string;
        agentId: string;
      } | null>,
  },
  events: {
    on: (event: string, handler: EventHandler): Promise<() => void> => {
      const listener = (_ipcEvent: Electron.IpcRendererEvent, payload: unknown) => {
        handler(payload);
      };
      ipcRenderer.on(`luna:event:${event}`, listener);
      return Promise.resolve(() => {
        ipcRenderer.removeListener(`luna:event:${event}`, listener);
      });
    },
  },
  window: {
    openNew: (options?: { pendingOpenProjectPath?: string | null }) =>
      ipcRenderer.invoke("luna:window:openNew", options),
    getCurrentWindow: () => ({
      minimize: () => ipcRenderer.invoke("luna:window:minimize"),
      close: () => ipcRenderer.invoke("luna:window:close"),
      toggleMaximize: () => ipcRenderer.invoke("luna:window:toggleMaximize"),
      isMaximized: () => ipcRenderer.invoke("luna:window:isMaximized"),
      setFullscreen: (fullscreen: boolean) =>
        ipcRenderer.invoke("luna:window:setFullscreen", fullscreen),
      isFullscreen: () => ipcRenderer.invoke("luna:window:isFullscreen"),
      updateChrome: (update: { backgroundColor?: string; trafficLightOffsetY?: number }) =>
        ipcRenderer.invoke("luna:window:updateChrome", update),
      onResized: (handler: EventHandler): (() => void) => {
        const listener = (_ipcEvent: Electron.IpcRendererEvent, payload: unknown) => {
          handler(payload);
        };
        ipcRenderer.on("luna:window:resized", listener);
        return () => {
          ipcRenderer.removeListener("luna:window:resized", listener);
        };
      },
      setBadgeCount: (count?: number) => ipcRenderer.invoke("luna:window:setBadgeCount", count),
    }),
  },
  dialog: {
    ask: (message: string, options?: Record<string, unknown>) =>
      ipcRenderer.invoke("luna:dialog:ask", message, options),
    askWithCheckbox: (message: string, options: Record<string, unknown>) =>
      ipcRenderer.invoke("luna:dialog:askWithCheckbox", message, options),
    open: (options?: Record<string, unknown>) => ipcRenderer.invoke("luna:dialog:open", options),
  },
  notification: {
    isSupported: () => ipcRenderer.invoke("luna:notification:isSupported"),
    sendNotification: (payload: { title: string; body?: string; data?: Record<string, unknown> }) =>
      ipcRenderer.invoke("luna:notification:send", payload),
  },
  opener: {
    openUrl: (url: string) => ipcRenderer.invoke("luna:opener:openUrl", url),
  },
  editor: {
    listTargets: (input?: { workspacePath?: string }) =>
      ipcRenderer.invoke("luna:editor:listTargets", input),
    openTarget: (input: {
      editorId: string;
      workspacePath: string;
      filePath?: string;
      line?: number;
      column?: number;
    }) => ipcRenderer.invoke("luna:editor:openTarget", input),
    openDefaultApp: (input: { path: string }) =>
      ipcRenderer.invoke("luna:editor:openDefaultApp", input),
  },
  webUtils: {
    getPathForFile: (file: File) => webUtils.getPathForFile(file),
  },
  menu: {
    showContextMenu: (input?: Record<string, unknown>) =>
      ipcRenderer.invoke("luna:menu:showContextMenu", input),
    setCapturingShortcut: (capturing: boolean) =>
      ipcRenderer.invoke("luna:menu:set-capturing-shortcut", capturing),
  },
  browser: {
    setShortcutPolicy: (input: BrowserKeyboardPolicy) =>
      ipcRenderer.invoke("luna:browser:set-shortcut-policy", input),
    profilePartition: LUNA_BROWSER_PROFILE_PARTITION,
    listProfiles: () => ipcRenderer.invoke("luna:browser:list-profiles"),
    createProfile: (input: unknown) => ipcRenderer.invoke("luna:browser:create-profile", input),
    renameProfile: (input: unknown) => ipcRenderer.invoke("luna:browser:rename-profile", input),
    removeProfile: (input: unknown) => ipcRenderer.invoke("luna:browser:remove-profile", input),
    registerAttachedBrowser: (input: AttachedBrowserRegistration) =>
      ipcRenderer.invoke("luna:browser:register-attached", input),
    unregisterWorkspaceBrowser: (browserId: string) =>
      ipcRenderer.invoke("luna:browser:unregister-workspace-browser", browserId),
    setWorkspaceActiveBrowser: (input: { workspaceId: string; browserId: string | null }) =>
      ipcRenderer.invoke("luna:browser:set-workspace-active-browser", input),
    focus: (browserId: string) => ipcRenderer.invoke("luna:browser:focus", browserId),
    openDevTools: (browserId: string) =>
      ipcRenderer.invoke("luna:browser:open-devtools", browserId),
    clearProfile: (input?: {
      slug?: string;
      legacyBrowserIds?: string[];
      hostServerIds?: string[];
    }) => ipcRenderer.invoke("luna:browser:clear-profile", input),
    listBookmarks: () => ipcRenderer.invoke("luna:browser:bookmarks:list"),
    addBookmark: (input: { title: string; url: string; folder?: string }) =>
      ipcRenderer.invoke("luna:browser:bookmarks:add", input),
    removeBookmark: (idOrUrl: string) =>
      ipcRenderer.invoke("luna:browser:bookmarks:remove", idOrUrl),
    importBookmarksHtml: (html: string) =>
      ipcRenderer.invoke("luna:browser:bookmarks:import", html),
    listPasswords: () => ipcRenderer.invoke("luna:browser:passwords:list"),
    savePassword: (input: { url: string; username: string; password: string }) =>
      ipcRenderer.invoke("luna:browser:passwords:save", input),
    getPasswordsForOrigin: (rawUrl: string) =>
      ipcRenderer.invoke("luna:browser:passwords:for-origin", rawUrl),
    removePassword: (id: string) => ipcRenderer.invoke("luna:browser:passwords:remove", id),
    importPasswordsCsv: (csv: string) => ipcRenderer.invoke("luna:browser:passwords:import", csv),
    listHistory: (query?: string) => ipcRenderer.invoke("luna:browser:history:list", query),
    recordHistory: (input: { url: string; title: string }) =>
      ipcRenderer.invoke("luna:browser:history:record", input),
    clearHistory: () => ipcRenderer.invoke("luna:browser:history:clear"),
    listCookies: (input: { partition: string; url: string }) =>
      ipcRenderer.invoke("luna:browser:cookies:list", input),
    importCookies: (input: { partition: string; raw: string }) =>
      ipcRenderer.invoke("luna:browser:cookies:import", input),
    clearSiteCookies: (input: { partition: string; url: string }) =>
      ipcRenderer.invoke("luna:browser:cookies:clear-site", input),
    pickImportFile: (kind: "bookmarks" | "passwords" | "cookies") =>
      ipcRenderer.invoke("luna:browser:pick-import-file", kind),
    ensureHostProxy: (input: {
      serverId: string;
      target: HostTransportSpec;
      profileSlug?: string;
      forceReconnect?: boolean;
    }) =>
      ipcRenderer.invoke(
        "luna:browser-proxy:ensure-host",
        input,
      ) as Promise<BrowserProxyStatusSnapshot>,
    updateHostProxyTarget: (input: { serverId: string; target: HostTransportSpec }) =>
      ipcRenderer.invoke("luna:browser-proxy:update-target", input),
    getHostProxyStatus: (serverId: string) =>
      ipcRenderer.invoke(
        "luna:browser-proxy:get-status",
        serverId,
      ) as Promise<BrowserProxyStatusSnapshot | null>,
    releaseHostProxy: (serverId: string) =>
      ipcRenderer.invoke("luna:browser-proxy:release-host", serverId),
    deliverProxyTicket: (input: { requestId: string; ticket?: string; error?: string }) =>
      ipcRenderer.invoke("luna:browser-proxy:deliver-ticket", input),
    executeAutomationCommand: (request: Record<string, unknown>) =>
      ipcRenderer.invoke("luna:browser:execute-automation-command", request),
    acknowledgeFocusGuard: (input: { token: string; composing: boolean }) =>
      ipcRenderer.send("luna:browser:focus-guard-ready", input),
    captureElement: (
      browserId: string,
      rect: { x: number; y: number; width: number; height: number },
    ) => ipcRenderer.invoke("luna:browser:capture-element", browserId, rect),
    copyElement: (payload: { text?: string; imageDataUrl?: string }) =>
      ipcRenderer.invoke("luna:browser:copy-element", payload),
  },
  museWeb: {
    getStatus: () => ipcRenderer.invoke("luna:muse-web:status"),
    openLogin: () => ipcRenderer.invoke("luna:muse-web:open-login"),
    logout: () => ipcRenderer.invoke("luna:muse-web:logout"),
  },
  museConnector: {
    getStatus: () => ipcRenderer.invoke("luna:muse-connector:status"),
    setEnabled: (input: { enabled: boolean; startTunnel?: boolean; providerId?: string }) =>
      ipcRenderer.invoke("luna:muse-connector:enable", input),
    regenerateToken: () => ipcRenderer.invoke("luna:muse-connector:regenerate-token"),
    controlTunnel: (input: { action: "start" | "stop"; providerId?: string }) =>
      ipcRenderer.invoke("luna:muse-connector:tunnel", input),
    getTailscaleStatus: () => ipcRenderer.invoke("luna:muse-connector:tailscale-status"),
    installTailscale: () => ipcRenderer.invoke("luna:muse-connector:tailscale-install"),
    openTailscaleFunnelSetup: () => ipcRenderer.invoke("luna:muse-connector:tailscale-setup"),
  },
});
