import { Browser } from '@wailsio/runtime';
import type { Terminal } from '@xterm/xterm';

export interface Link {
  url: string;
  start: { x: number; y: number }; // cells, from 1; end included
  end: { x: number; y: number };
}

// Only https: what a program prints is not trusted.
const url = /https:\/\/[^\s"'<>()]+/g;

// The links of one line of output that the terminal wrapped into rows of cols
// cells, the first of them being row `first`.
export function linksIn(rows: string[], cols: number, first: number): Link[] {
  const text = rows.map((row) => row.padEnd(cols)).join('');
  const cell = (i: number) => ({ x: (i % cols) + 1, y: first + Math.floor(i / cols) });
  return [...text.matchAll(url)].map((m) => ({
    url: m[0],
    start: cell(m.index),
    end: cell(m.index + m[0].length - 1),
  }));
}

// Opens a clicked link in the user's browser: a sign-in may print one.
export function openLinks(term: Terminal) {
  term.registerLinkProvider({
    provideLinks(y, callback) {
      const buffer = term.buffer.active;
      let first = y - 1;
      while (first > 0 && buffer.getLine(first)?.isWrapped) first--;
      const rows: string[] = [];
      for (let i = first; i === first || buffer.getLine(i)?.isWrapped; i++) {
        rows.push(buffer.getLine(i)?.translateToString(false) ?? '');
      }
      callback(
        linksIn(rows, term.cols, first + 1).map((link) => ({
          range: { start: link.start, end: link.end },
          text: link.url,
          activate: () => void Browser.OpenURL(link.url),
        })),
      );
    },
  });
}
