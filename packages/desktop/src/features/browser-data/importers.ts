export interface ImportedBookmark {
  title: string;
  url: string;
  folder?: string;
}

export interface ImportedPassword {
  name: string;
  url: string;
  username: string;
  password: string;
  note?: string;
}

export interface ImportedCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  expirationDate?: number;
  sameSite?: "unspecified" | "no_restriction" | "lax" | "strict";
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

/**
 * Parse standard Netscape / Chrome / Edge / Brave exported `bookmarks.html`.
 */
export function parseBookmarksHtml(html: string): ImportedBookmark[] {
  const results: ImportedBookmark[] = [];
  const seenUrls = new Set<string>();
  const folderStack: string[] = [];
  const tokenRegex = /<H3[^>]*>([\s\S]*?)<\/H3>|<\/DL>|<A\s+([^>]*)>([\s\S]*?)<\/A>/gi;

  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(html)) !== null) {
    if (match[1] !== undefined) {
      const folderName = decodeHtmlEntities(match[1].replace(/<[^>]+>/g, ""));
      if (folderName) {
        folderStack.push(folderName);
      }
      continue;
    }

    if (match[0].toUpperCase() === "</DL>") {
      folderStack.pop();
      continue;
    }

    const attrs = match[2] ?? "";
    const rawTitle = match[3] ?? "";
    const hrefMatch = attrs.match(/HREF\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch) continue;

    const url = hrefMatch[1].trim();
    if (!/^https?:\/\//i.test(url) || seenUrls.has(url)) continue;

    seenUrls.add(url);
    const title = decodeHtmlEntities(rawTitle.replace(/<[^>]+>/g, "")) || url;
    const folder = folderStack.length > 0 ? folderStack[folderStack.length - 1] : undefined;
    results.push({ title, url, ...(folder ? { folder } : {}) });
  }

  return results;
}

function parseCsvRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (inQuotes) {
      if (ch === '"') {
        if (csv[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && csv[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((value) => value.length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  row.push(cell);
  if (row.some((value) => value.length > 0)) {
    rows.push(row);
  }
  return rows;
}

/**
 * Parse standard Chrome / Edge / Brave / Firefox exported passwords CSV.
 */
export function parsePasswordsCsv(csv: string): ImportedPassword[] {
  const rows = parseCsvRows(csv.replace(/^\uFEFF/, ""));
  if (rows.length < 2) return [];

  const header = rows[0].map((col) => col.trim().toLowerCase());
  const idx = {
    name: header.findIndex((h) => h === "name" || h === "title"),
    url: header.findIndex((h) => h === "url" || h === "origin" || h === "website"),
    username: header.findIndex((h) => h === "username" || h === "login" || h === "email"),
    password: header.findIndex((h) => h === "password" || h === "pass"),
    note: header.findIndex((h) => h === "note" || h === "notes"),
  };

  if (idx.url === -1 || idx.password === -1) {
    return [];
  }

  const results: ImportedPassword[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const url = (cols[idx.url] ?? "").trim();
    const password = cols[idx.password] ?? "";
    if (!url || !password) continue;

    const username = idx.username >= 0 ? (cols[idx.username] ?? "").trim() : "";
    const name = idx.name >= 0 ? (cols[idx.name] ?? "").trim() : "";
    const note = idx.note >= 0 ? (cols[idx.note] ?? "").trim() : "";
    results.push({
      name: name || url,
      url,
      username,
      password,
      ...(note ? { note } : {}),
    });
  }

  return results;
}

function normalizeSameSite(raw: unknown): ImportedCookie["sameSite"] {
  if (typeof raw !== "string") return undefined;
  const lower = raw.toLowerCase();
  if (lower === "strict") return "strict";
  if (lower === "lax") return "lax";
  if (lower === "none" || lower === "no_restriction") return "no_restriction";
  return "unspecified";
}

function parseJsonCookies(trimmed: string): ImportedCookie[] {
  const parsed = JSON.parse(trimmed) as unknown;
  let list: unknown[] = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (
    parsed &&
    typeof parsed === "object" &&
    Array.isArray((parsed as { cookies?: unknown }).cookies)
  ) {
    list = (parsed as { cookies: unknown[] }).cookies;
  }

  const results: ImportedCookie[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const name = typeof record.name === "string" ? record.name : "";
    const value = typeof record.value === "string" ? record.value : "";
    const domain = typeof record.domain === "string" ? record.domain.trim() : "";
    if (!name || !domain) continue;

    const expirationRaw = record.expirationDate ?? record.expires;
    const expirationDate =
      typeof expirationRaw === "number" && Number.isFinite(expirationRaw) && expirationRaw > 0
        ? expirationRaw
        : undefined;

    results.push({
      name,
      value,
      domain,
      path: typeof record.path === "string" && record.path ? record.path : "/",
      secure: Boolean(record.secure),
      httpOnly: Boolean(record.httpOnly),
      ...(expirationDate ? { expirationDate } : {}),
      sameSite: normalizeSameSite(record.sameSite),
    });
  }
  return results;
}

function parseNetscapeCookies(raw: string): ImportedCookie[] {
  const results: ImportedCookie[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const parts = trimmed.split("\t");
    if (parts.length < 7) continue;
    const [domain, _flag, cookiePath, secureStr, expiryStr, name, ...rest] = parts;
    const value = rest.join("\t");
    if (!domain || !name) continue;
    const expiry = Number.parseInt(expiryStr, 10);
    results.push({
      name,
      value,
      domain: domain.trim(),
      path: cookiePath.trim() || "/",
      secure: secureStr.trim().toUpperCase() === "TRUE",
      httpOnly: false,
      ...(Number.isFinite(expiry) && expiry > 0 ? { expirationDate: expiry } : {}),
    });
  }
  return results;
}

/**
 * Parse cookies from either JSON export (EditThisCookie / Playwright) or Netscape `cookies.txt`.
 */
export function parseCookiesImport(raw: string): ImportedCookie[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      return parseJsonCookies(trimmed);
    } catch {
      return [];
    }
  }
  return parseNetscapeCookies(trimmed);
}
