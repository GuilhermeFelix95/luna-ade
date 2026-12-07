import { readFile } from "node:fs/promises";
import path from "node:path";
import { BrowserWindow, dialog, ipcMain } from "electron";
import {
  BrowserDataManager,
  clearSiteCookies,
  importCookiesToPartition,
  listCookiesForUrl,
} from "./store.js";

export function registerBrowserDataIpc(userDataPath: string): void {
  const manager = new BrowserDataManager(userDataPath);

  ipcMain.handle("luna:browser:bookmarks:list", () => manager.listBookmarks());
  ipcMain.handle(
    "luna:browser:bookmarks:add",
    (_event, input: { title: string; url: string; folder?: string }) => manager.addBookmark(input),
  );
  ipcMain.handle("luna:browser:bookmarks:remove", (_event, idOrUrl: string) =>
    manager.removeBookmark(idOrUrl),
  );
  ipcMain.handle("luna:browser:bookmarks:import", (_event, html: string) =>
    manager.importBookmarksHtml(html),
  );

  ipcMain.handle("luna:browser:passwords:list", () => manager.listPasswords());
  ipcMain.handle(
    "luna:browser:passwords:save",
    (_event, input: { url: string; username: string; password: string }) =>
      manager.savePassword(input),
  );
  ipcMain.handle("luna:browser:passwords:for-origin", (_event, rawUrl: string) =>
    manager.getPasswordsForOrigin(rawUrl),
  );
  ipcMain.handle("luna:browser:passwords:remove", (_event, id: string) =>
    manager.removePassword(id),
  );
  ipcMain.handle("luna:browser:passwords:import", (_event, csv: string) =>
    manager.importPasswordsCsv(csv),
  );

  ipcMain.handle("luna:browser:history:list", (_event, query?: string) =>
    manager.listHistory(query),
  );
  ipcMain.handle("luna:browser:history:record", (_event, input: { url: string; title: string }) =>
    manager.recordHistory(input),
  );
  ipcMain.handle("luna:browser:history:clear", () => manager.clearHistory());

  ipcMain.handle("luna:browser:cookies:list", (_event, input: { partition: string; url: string }) =>
    listCookiesForUrl(input.partition, input.url),
  );
  ipcMain.handle(
    "luna:browser:cookies:import",
    (_event, input: { partition: string; raw: string }) =>
      importCookiesToPartition(input.partition, input.raw),
  );
  ipcMain.handle(
    "luna:browser:cookies:clear-site",
    (_event, input: { partition: string; url: string }) =>
      clearSiteCookies(input.partition, input.url),
  );

  ipcMain.handle(
    "luna:browser:pick-import-file",
    async (event, kind: "bookmarks" | "passwords" | "cookies") => {
      const win = BrowserWindow.fromWebContents(event.sender) ?? BrowserWindow.getFocusedWindow();
      const filterByKind: Record<"bookmarks" | "passwords" | "cookies", Electron.FileFilter[]> = {
        bookmarks: [{ name: "HTML Bookmarks", extensions: ["html", "htm"] }],
        passwords: [{ name: "CSV Passwords", extensions: ["csv"] }],
        cookies: [{ name: "Cookies (JSON / Netscape)", extensions: ["json", "txt"] }],
      };
      const filters = filterByKind[kind];

      const result = win
        ? await dialog.showOpenDialog(win, { properties: ["openFile"], filters })
        : await dialog.showOpenDialog({ properties: ["openFile"], filters });
      if (result.canceled || result.filePaths.length === 0) {
        return null;
      }
      const filePath = result.filePaths[0];
      const content = await readFile(filePath, "utf8");
      return { fileName: path.basename(filePath), content };
    },
  );
}
