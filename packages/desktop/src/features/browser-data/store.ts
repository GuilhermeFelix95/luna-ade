import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { safeStorage, session } from "electron";
import {
  parseBookmarksHtml,
  parseCookiesImport,
  parsePasswordsCsv,
  type ImportedCookie,
} from "./importers.js";

export interface BrowserBookmarkEntry {
  id: string;
  title: string;
  url: string;
  folder?: string;
  createdAt: string;
}

export interface BrowserPasswordSummary {
  id: string;
  origin: string;
  url: string;
  username: string;
  updatedAt: string;
}

export interface BrowserPasswordSecret {
  id: string;
  origin: string;
  username: string;
  password: string;
}

interface StoredPasswordRecord {
  id: string;
  origin: string;
  url: string;
  username: string;
  encryptedPasswordBase64: string;
  encrypted: boolean;
  updatedAt: string;
}

export interface BrowserHistoryEntry {
  id: string;
  url: string;
  title: string;
  visitedAt: string;
}

export interface BrowserSiteCookieSummary {
  name: string;
  domain: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
}

const MAX_HISTORY_ENTRIES = 1000;

function extractOrigin(rawUrl: string): string {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return rawUrl.trim();
  }
}

async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJsonFile(filePath: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(value, null, 2), "utf8");
}

function encryptSecret(plainText: string): { encryptedPasswordBase64: string; encrypted: boolean } {
  if (safeStorage.isEncryptionAvailable()) {
    const buf = safeStorage.encryptString(plainText);
    return { encryptedPasswordBase64: buf.toString("base64"), encrypted: true };
  }
  return {
    encryptedPasswordBase64: Buffer.from(plainText, "utf8").toString("base64"),
    encrypted: false,
  };
}

function decryptSecret(record: StoredPasswordRecord): string {
  const buf = Buffer.from(record.encryptedPasswordBase64, "base64");
  if (record.encrypted && safeStorage.isEncryptionAvailable()) {
    return safeStorage.decryptString(buf);
  }
  return buf.toString("utf8");
}

export class BrowserDataManager {
  private readonly bookmarksPath: string;
  private readonly passwordsPath: string;
  private readonly historyPath: string;

  constructor(userDataPath: string) {
    const baseDir = path.join(userDataPath, "browser-data");
    this.bookmarksPath = path.join(baseDir, "bookmarks.json");
    this.passwordsPath = path.join(baseDir, "passwords.json");
    this.historyPath = path.join(baseDir, "history.json");
  }

  async listBookmarks(): Promise<BrowserBookmarkEntry[]> {
    return readJsonFile<BrowserBookmarkEntry[]>(this.bookmarksPath, []);
  }

  async addBookmark(input: {
    title: string;
    url: string;
    folder?: string;
  }): Promise<BrowserBookmarkEntry[]> {
    const url = input.url.trim();
    if (!url) return this.listBookmarks();
    const list = await this.listBookmarks();
    const existingIdx = list.findIndex((item) => item.url === url);
    const entry: BrowserBookmarkEntry = {
      id: existingIdx >= 0 ? list[existingIdx].id : randomUUID(),
      title: input.title.trim() || url,
      url,
      ...(input.folder?.trim() ? { folder: input.folder.trim() } : {}),
      createdAt: new Date().toISOString(),
    };
    const next =
      existingIdx >= 0
        ? list.map((item, idx) => (idx === existingIdx ? entry : item))
        : [entry, ...list];
    await writeJsonFile(this.bookmarksPath, next);
    return next;
  }

  async removeBookmark(idOrUrl: string): Promise<BrowserBookmarkEntry[]> {
    const list = await this.listBookmarks();
    const next = list.filter((item) => item.id !== idOrUrl && item.url !== idOrUrl);
    await writeJsonFile(this.bookmarksPath, next);
    return next;
  }

  async importBookmarksHtml(html: string): Promise<{ imported: number; total: number }> {
    const parsed = parseBookmarksHtml(html);
    if (parsed.length === 0) {
      const current = await this.listBookmarks();
      return { imported: 0, total: current.length };
    }
    const existing = await this.listBookmarks();
    const seen = new Set(existing.map((b) => b.url));
    let imported = 0;
    const additions: BrowserBookmarkEntry[] = [];
    const now = new Date().toISOString();
    for (const item of parsed) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      imported++;
      additions.push({
        id: randomUUID(),
        title: item.title,
        url: item.url,
        ...(item.folder ? { folder: item.folder } : {}),
        createdAt: now,
      });
    }
    const next = [...additions, ...existing];
    await writeJsonFile(this.bookmarksPath, next);
    return { imported, total: next.length };
  }

  private async readStoredPasswords(): Promise<StoredPasswordRecord[]> {
    return readJsonFile<StoredPasswordRecord[]>(this.passwordsPath, []);
  }

  async listPasswords(): Promise<BrowserPasswordSummary[]> {
    const records = await this.readStoredPasswords();
    return records.map(({ id, origin, url, username, updatedAt }) => ({
      id,
      origin,
      url,
      username,
      updatedAt,
    }));
  }

  async savePassword(input: {
    url: string;
    username: string;
    password: string;
  }): Promise<BrowserPasswordSummary[]> {
    const url = input.url.trim();
    const origin = extractOrigin(url);
    const username = input.username.trim();
    if (!origin || !input.password) {
      return this.listPasswords();
    }
    const records = await this.readStoredPasswords();
    const existingIdx = records.findIndex(
      (item) => item.origin === origin && item.username === username,
    );
    const secret = encryptSecret(input.password);
    const record: StoredPasswordRecord = {
      id: existingIdx >= 0 ? records[existingIdx].id : randomUUID(),
      origin,
      url,
      username,
      encryptedPasswordBase64: secret.encryptedPasswordBase64,
      encrypted: secret.encrypted,
      updatedAt: new Date().toISOString(),
    };
    const next =
      existingIdx >= 0
        ? records.map((item, idx) => (idx === existingIdx ? record : item))
        : [record, ...records];
    await writeJsonFile(this.passwordsPath, next);
    return next.map(({ id, origin: o, url: u, username: un, updatedAt }) => ({
      id,
      origin: o,
      url: u,
      username: un,
      updatedAt,
    }));
  }

  async getPasswordsForOrigin(rawUrl: string): Promise<BrowserPasswordSecret[]> {
    const origin = extractOrigin(rawUrl);
    const records = await this.readStoredPasswords();
    const matches: BrowserPasswordSecret[] = [];
    for (const record of records) {
      if (record.origin !== origin) continue;
      try {
        matches.push({
          id: record.id,
          origin: record.origin,
          username: record.username,
          password: decryptSecret(record),
        });
      } catch {
        // Skip records that cannot be decrypted on this machine.
      }
    }
    return matches;
  }

  async removePassword(id: string): Promise<BrowserPasswordSummary[]> {
    const records = await this.readStoredPasswords();
    const next = records.filter((item) => item.id !== id);
    await writeJsonFile(this.passwordsPath, next);
    return next.map(({ id: itemId, origin, url, username, updatedAt }) => ({
      id: itemId,
      origin,
      url,
      username,
      updatedAt,
    }));
  }

  async importPasswordsCsv(csv: string): Promise<{ imported: number; total: number }> {
    const parsed = parsePasswordsCsv(csv);
    let imported = 0;
    for (const item of parsed) {
      await this.savePassword({
        url: item.url,
        username: item.username,
        password: item.password,
      });
      imported++;
    }
    const all = await this.listPasswords();
    return { imported, total: all.length };
  }

  async listHistory(query?: string): Promise<BrowserHistoryEntry[]> {
    const list = await readJsonFile<BrowserHistoryEntry[]>(this.historyPath, []);
    const trimmed = query?.trim().toLowerCase();
    if (!trimmed) return list;
    return list.filter(
      (item) =>
        item.title.toLowerCase().includes(trimmed) || item.url.toLowerCase().includes(trimmed),
    );
  }

  async recordHistory(input: { url: string; title: string }): Promise<void> {
    const url = input.url.trim();
    if (!/^https?:\/\//i.test(url)) return;
    const list = await readJsonFile<BrowserHistoryEntry[]>(this.historyPath, []);
    const filtered = list.filter((item) => item.url !== url);
    const next: BrowserHistoryEntry[] = [
      {
        id: randomUUID(),
        url,
        title: input.title.trim() || url,
        visitedAt: new Date().toISOString(),
      },
      ...filtered,
    ].slice(0, MAX_HISTORY_ENTRIES);
    await writeJsonFile(this.historyPath, next);
  }

  async clearHistory(): Promise<void> {
    await writeJsonFile(this.historyPath, []);
  }
}

function cookieUrlFromDomain(cookie: ImportedCookie): string {
  const host = cookie.domain.replace(/^\./, "");
  const scheme = cookie.secure ? "https" : "http";
  const cookiePath = cookie.path.startsWith("/") ? cookie.path : `/${cookie.path}`;
  return `${scheme}://${host}${cookiePath}`;
}

export async function importCookiesToPartition(
  partition: string,
  raw: string,
): Promise<{ imported: number; failed: number }> {
  const cookies = parseCookiesImport(raw);
  const ses = session.fromPartition(partition);
  let imported = 0;
  let failed = 0;
  for (const cookie of cookies) {
    try {
      await ses.cookies.set({
        url: cookieUrlFromDomain(cookie),
        name: cookie.name,
        value: cookie.value,
        domain: cookie.domain,
        path: cookie.path,
        secure: cookie.secure,
        httpOnly: cookie.httpOnly,
        ...(cookie.expirationDate ? { expirationDate: cookie.expirationDate } : {}),
        ...(cookie.sameSite ? { sameSite: cookie.sameSite } : {}),
      });
      imported++;
    } catch {
      failed++;
    }
  }
  await ses.cookies.flushStore();
  return { imported, failed };
}

export async function listCookiesForUrl(
  partition: string,
  rawUrl: string,
): Promise<BrowserSiteCookieSummary[]> {
  const ses = session.fromPartition(partition);
  const cookies = /^https?:\/\//i.test(rawUrl)
    ? await ses.cookies.get({ url: rawUrl })
    : await ses.cookies.get({});
  return cookies.map((c) => ({
    name: c.name,
    domain: c.domain ?? "",
    path: c.path ?? "/",
    secure: Boolean(c.secure),
    httpOnly: Boolean(c.httpOnly),
  }));
}

export async function clearSiteCookies(partition: string, rawUrl: string): Promise<number> {
  const ses = session.fromPartition(partition);
  const cookies = await ses.cookies.get({ url: rawUrl });
  let removed = 0;
  for (const c of cookies) {
    const scheme = c.secure ? "https" : "http";
    const host = (c.domain ?? "").replace(/^\./, "");
    const targetUrl = host ? `${scheme}://${host}${c.path ?? "/"}` : rawUrl;
    await ses.cookies.remove(targetUrl, c.name);
    removed++;
  }
  await ses.cookies.flushStore();
  return removed;
}
