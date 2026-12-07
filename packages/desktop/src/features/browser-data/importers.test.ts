import { describe, expect, it } from "vitest";
import { parseBookmarksHtml, parseCookiesImport, parsePasswordsCsv } from "./importers.js";

describe("browser-data importers", () => {
  it("parses Netscape/Chrome bookmarks HTML and deduplicates URLs", () => {
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
      <DL><p>
        <DT><H3>Dev Tools</H3>
        <DL><p>
          <DT><A HREF="https://github.com/getluna">Luna &amp; GitHub</A>
          <DT><A HREF="https://github.com/getluna">Duplicate</A>
          <DT><A HREF="javascript:void(0)">Ignore JS</A>
        </DL><p>
      </DL><p>`;

    expect(parseBookmarksHtml(html)).toEqual([
      { title: "Luna & GitHub", url: "https://github.com/getluna", folder: "Dev Tools" },
    ]);
  });

  it("parses Chrome/Edge passwords CSV with quoted commas", () => {
    const csv = [
      "name,url,username,password,note",
      '"GitHub, Inc.",https://github.com/login,dev@example.com,"s3cr3t,pass",Main account',
    ].join("\r\n");

    expect(parsePasswordsCsv(csv)).toEqual([
      {
        name: "GitHub, Inc.",
        url: "https://github.com/login",
        username: "dev@example.com",
        password: "s3cr3t,pass",
        note: "Main account",
      },
    ]);
  });

  it("parses JSON cookies and Netscape cookies.txt", () => {
    const json = JSON.stringify([
      {
        name: "session",
        value: "abc123",
        domain: ".example.com",
        path: "/",
        secure: true,
        httpOnly: true,
        sameSite: "lax",
      },
    ]);
    expect(parseCookiesImport(json)).toEqual([
      {
        name: "session",
        value: "abc123",
        domain: ".example.com",
        path: "/",
        secure: true,
        httpOnly: true,
        sameSite: "lax",
      },
    ]);

    const netscape =
      "# Netscape HTTP Cookie File\n.luna.sh\tTRUE\t/\tTRUE\t1893456000\tauth\ttok123";
    expect(parseCookiesImport(netscape)).toEqual([
      {
        name: "auth",
        value: "tok123",
        domain: ".luna.sh",
        path: "/",
        secure: true,
        httpOnly: false,
        expirationDate: 1893456000,
      },
    ]);
  });
});
