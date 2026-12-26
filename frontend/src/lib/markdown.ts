// The Markdown agents write, read into a tree the UI builds elements from. It
// never produces HTML: what an agent writes is not trusted.

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string; lang?: string }
  | { type: 'strong' | 'em' | 'del'; children: Inline[] }
  | { type: 'link'; url: string; children: Inline[] }
  | { type: 'file'; path: string; line?: number; endLine?: number; children: Inline[] }; // a file link (relative or file://)

export type Block =
  | { type: 'p'; children: Inline[] }
  | { type: 'heading'; level: number; children: Inline[] }
  | { type: 'code'; text: string; lang?: string }
  | { type: 'rule' }
  | { type: 'quote'; blocks: Block[] }
  | { type: 'list'; ordered: boolean; start: number; items: Block[][] }
  | { type: 'table'; head: Inline[][]; rows: Inline[][][] };

// Deeper nesting is left as text, so that no input can exhaust the stack.
const maxDepth = 6;

// Only web addresses can be clicked; images are never loaded.
const bare =
  /(?<![\w.@/-])(?:localhost|127\.0\.0\.1):\d+(?:[/?#][^\s<>()"'`*]*[^\s<>()"'`*.,;:!?])?(?![\w@-])|https?:\/\/[^\s<>()"'`*]*[^\s<>()"'`*.,;:!?]/;

const link = (url: string, child: Inline): Inline => ({
  type: 'link',
  url: url.startsWith('http') ? url : 'http://' + url,
  children: [child],
});

// Agents often write an address as code: it is clickable just the same.
function codeSpan(text: string): Inline {
  const code: Inline = { type: 'code', text };
  return bare.exec(text)?.[0] === text ? link(text, code) : code;
}

function parseFileURL(raw: string): { path: string; line?: number; endLine?: number } | null {
  if (!raw.startsWith('file:///')) return null;
  let body = raw.slice('file://'.length);
  let line: number | undefined;
  let endLine: number | undefined;
  const hash = body.indexOf('#');
  if (hash !== -1) {
    const frag = body.slice(hash + 1);
    body = body.slice(0, hash);
    const m = /^L(\d+)(?:-L?(\d+))?$/i.exec(frag);
    if (m) {
      line = parseInt(m[1], 10);
      if (m[2]) endLine = parseInt(m[2], 10);
    }
  }
  try {
    body = decodeURIComponent(body);
  } catch {
    // Keep raw path if percent-encoding is malformed.
  }
  return body ? { path: body, line, endLine } : null;
}

const escRule = /\\([\\`*_~[\]()#+\-.!|>])/y;
const codeRule = /(`+)([\s\S]*?[^`])\1(?!`)/y;
const imgRule = /!\[([^\]\n]*)\]\([^)\s]*\)/y;
const httpLinkRule = /\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/y;
const fileURLLinkRule = /\[([^\]\n]+)\]\((file:\/\/\/[^)\s]+)\)/y;
const relFileLinkRule = /\[([^\]\n]+)\]\(([^)\s:]+)\)/y;
const bareRule = new RegExp(bare.source, 'y');
const strongStarRule = /\*\*(?=\S)([\s\S]*?\S)\*\*/y;
const strongUnderRule = /__(?=\S)([\s\S]*?\S)__/y;
const delRule = /~~(?=\S)([\s\S]*?\S)~~/y;
const emStarRule = /\*(?![\s*])((?:\*\*[^*]+\*\*|[^*])+?)(?<!\s)\*(?!\*)/y;
// "_" inside a word is part of it, as in snake_case.
const emUnderRule = /(?<![\p{L}\p{N}_])_(?![\s_])([^_]+?)(?<!\s)_(?![\p{L}\p{N}_])/uy;

// Fast-skip everything that cannot start an inline token.
const plainSkip = /[^\\`![*_~hl1]+/y;
const plainRun = /[*_~`]+|[\s\S]/y;

// Text that is not Markdown, such as what the user wrote: only its links.
export function linkify(text: string): Inline[] {
  return text
    .split(new RegExp(`(${bare.source})`))
    .map((part, i): Inline =>
      i % 2 ? link(part, { type: 'text', text: part }) : { type: 'text', text: part },
    )
    .filter((node) => node.type !== 'text' || node.text);
}

export function spans(text: string, depth = 0): Inline[] {
  if (depth > maxDepth) return [{ type: 'text', text }];
  const out: Inline[] = [];
  let plain = '';
  const flush = () => {
    if (plain) out.push({ type: 'text', text: plain });
    plain = '';
  };
  // Track markers that have no closing delimiter remaining in text to prevent O(N^2) scans.
  let noDoubleStar = false;
  let noDoubleUnder = false;
  let noTilde = false;
  let noTick = false;
  let noStar = false;
  let noUnder = false;

  const len = text.length;
  for (let i = 0; i < len; ) {
    plainSkip.lastIndex = i;
    const skip = plainSkip.exec(text);
    if (skip) {
      plain += skip[0];
      i += skip[0].length;
      if (i >= len) break;
    }

    const ch = text.charCodeAt(i);
    let m: RegExpExecArray | null = null;

    if (ch === 92 /* \ */) {
      escRule.lastIndex = i;
      if ((m = escRule.exec(text))) {
        flush();
        out.push({ type: 'text', text: m[1] });
        i += m[0].length;
        continue;
      }
    } else if (ch === 96 /* ` */) {
      if (!noTick) {
        if (text.indexOf('`', i + 1) === -1) {
          noTick = true;
        } else {
          codeRule.lastIndex = i;
          if ((m = codeRule.exec(text))) {
            flush();
            out.push(codeSpan(m[2]));
            i += m[0].length;
            continue;
          }
          if (text.charCodeAt(i + 1) !== 96) noTick = true;
        }
      }
    } else if (ch === 33 /* ! */) {
      imgRule.lastIndex = i;
      if ((m = imgRule.exec(text))) {
        flush();
        out.push({ type: 'text', text: m[1] });
        i += m[0].length;
        continue;
      }
    } else if (ch === 91 /* [ */) {
      httpLinkRule.lastIndex = i;
      if ((m = httpLinkRule.exec(text))) {
        flush();
        out.push({ type: 'link', url: m[2], children: spans(m[1], depth + 1) });
        i += m[0].length;
        continue;
      }
      fileURLLinkRule.lastIndex = i;
      if ((m = fileURLLinkRule.exec(text))) {
        flush();
        const parsed = parseFileURL(m[2]);
        out.push(
          parsed
            ? { type: 'file', ...parsed, children: spans(m[1], depth + 1) }
            : { type: 'text', text: m[0] },
        );
        i += m[0].length;
        continue;
      }
      relFileLinkRule.lastIndex = i;
      if ((m = relFileLinkRule.exec(text))) {
        flush();
        out.push({ type: 'file', path: m[2], children: spans(m[1], depth + 1) });
        i += m[0].length;
        continue;
      }
    } else if (ch === 104 /* h */ || ch === 108 /* l */ || ch === 49 /* 1 */) {
      if (
        (ch === 104 && (text.startsWith('http://', i) || text.startsWith('https://', i))) ||
        (ch === 108 && text.startsWith('localhost:', i)) ||
        (ch === 49 && text.startsWith('127.0.0.1:', i))
      ) {
        bareRule.lastIndex = i;
        if ((m = bareRule.exec(text))) {
          flush();
          out.push(link(m[0], { type: 'text', text: m[0] }));
          i += m[0].length;
          continue;
        }
      }
    } else if (ch === 42 /* * */) {
      if (text.charCodeAt(i + 1) === 42) {
        if (!noDoubleStar) {
          if (text.indexOf('**', i + 2) === -1) {
            noDoubleStar = true;
          } else {
            strongStarRule.lastIndex = i;
            if ((m = strongStarRule.exec(text))) {
              flush();
              out.push({ type: 'strong', children: spans(m[1], depth + 1) });
              i += m[0].length;
              continue;
            }
            if (i + 2 < len && !/\s/.test(text[i + 2])) noDoubleStar = true;
          }
        }
      } else if (!noStar) {
        if (text.indexOf('*', i + 1) === -1) {
          noStar = true;
        } else {
          emStarRule.lastIndex = i;
          if ((m = emStarRule.exec(text))) {
            flush();
            out.push({ type: 'em', children: spans(m[1], depth + 1) });
            i += m[0].length;
            continue;
          }
          if (i + 1 < len && !/\s/.test(text[i + 1])) noStar = true;
        }
      }
    } else if (ch === 95 /* _ */) {
      if (text.charCodeAt(i + 1) === 95) {
        if (!noDoubleUnder) {
          if (text.indexOf('__', i + 2) === -1) {
            noDoubleUnder = true;
          } else {
            strongUnderRule.lastIndex = i;
            if ((m = strongUnderRule.exec(text))) {
              flush();
              out.push({ type: 'strong', children: spans(m[1], depth + 1) });
              i += m[0].length;
              continue;
            }
            if (i + 2 < len && !/\s/.test(text[i + 2])) noDoubleUnder = true;
          }
        }
      } else if (!noUnder) {
        if (text.indexOf('_', i + 1) === -1) {
          noUnder = true;
        } else {
          emUnderRule.lastIndex = i;
          if ((m = emUnderRule.exec(text))) {
            flush();
            out.push({ type: 'em', children: spans(m[1], depth + 1) });
            i += m[0].length;
            continue;
          }
        }
      }
    } else if (ch === 126 /* ~ */ && text.charCodeAt(i + 1) === 126) {
      if (!noTilde) {
        if (text.indexOf('~~', i + 2) === -1) {
          noTilde = true;
        } else {
          delRule.lastIndex = i;
          if ((m = delRule.exec(text))) {
            flush();
            out.push({ type: 'del', children: spans(m[1], depth + 1) });
            i += m[0].length;
            continue;
          }
          if (i + 2 < len && !/\s/.test(text[i + 2])) noTilde = true;
        }
      }
    }

    // A run of markers that opened nothing stays whole.
    plainRun.lastIndex = i;
    const [chars] = plainRun.exec(text)!;
    plain += chars;
    i += chars.length;
  }
  flush();
  return out;
}

const fence = /^\s{0,3}(`{3,}|~{3,})/;
const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*$/;
const rule = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const quote = /^\s{0,3}>\s?/;
const item = /^(\s*)([-*+]|\d{1,9}[.)])(\s+)(.*)$/;
const divider = /^\s*\|?(\s*:?-+:?\s*\|)+(\s*:?-+:?\s*)?$/;

const startsTable = (lines: string[], i: number) =>
  lines[i].includes('|') && divider.test(lines[i + 1] ?? '');

const startsBlock = (lines: string[], i: number) =>
  [fence, heading, rule, quote, item].some((re) => re.test(lines[i])) || startsTable(lines, i);

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||(?<!\\)\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => spans(cell.trim()));

type Parsed = [Block, number]; // the block and the line after it

function code(lines: string[], i: number): Parsed {
  const open = fence.exec(lines[i])![1];
  const lang = lines[i].trim().slice(open.length).trim().split(/\s+/)[0] || undefined;
  let end = i + 1;
  // A block still being written has no closing fence.
  while (end < lines.length && !lines[end].trim().startsWith(open)) end++;
  return [{ type: 'code', text: lines.slice(i + 1, end).join('\n'), lang }, end + 1];
}

function table(lines: string[], i: number): Parsed {
  let end = i + 2;
  while (end < lines.length && lines[end].includes('|')) end++;
  const rows = lines.slice(i + 2, end).map(cells);
  return [{ type: 'table', head: cells(lines[i]), rows }, end];
}

const LIST_ITEM_CACHE_LIMIT = 512;
const listItemCache = new Map<string, Block[]>();

function parseListItem(body: string[], depth: number): Block[] {
  const key = `${depth}\0${body.join('\n')}`;
  const cached = listItemCache.get(key);
  if (cached) return cached;
  const parsed = blocks(body, depth);
  listItemCache.set(key, parsed);
  if (listItemCache.size > LIST_ITEM_CACHE_LIMIT) {
    const oldest = listItemCache.keys().next().value;
    if (oldest !== undefined) listItemCache.delete(oldest);
  }
  return parsed;
}

function list(lines: string[], i: number, depth: number): Parsed {
  const first = item.exec(lines[i])!;
  const ordered = /\d/.test(first[2]);
  const items: Block[][] = [];
  let m: RegExpExecArray | null = first;
  while (m && m[1].length === first[1].length && /\d/.test(m[2]) === ordered) {
    const indent = m[1].length + m[2].length + 1; // what belongs to the item
    const body = [m[4]];
    for (i++; i < lines.length; i++) {
      const spaces = lines[i].length - lines[i].trimStart().length;
      if (!lines[i].trim()) {
        const after = lines.slice(i + 1).find((l) => l.trim());
        if (!after || after.length - after.trimStart().length <= first[1].length) break;
        body.push('');
      } else if (spaces > first[1].length) {
        body.push(lines[i].slice(Math.min(spaces, indent)));
      } else {
        break;
      }
    }
    items.push(parseListItem(body, depth + 1));
    let next = i;
    while (next < lines.length && !lines[next].trim()) next++;
    m = item.exec(lines[next] ?? '');
    if (m && m[1].length === first[1].length && /\d/.test(m[2]) === ordered) i = next;
  }
  return [{ type: 'list', ordered, start: ordered ? parseInt(first[2], 10) : 1, items }, i];
}

function quoted(lines: string[], i: number, depth: number): Parsed {
  const body: string[] = [];
  for (; i < lines.length && quote.test(lines[i]); i++) body.push(lines[i].replace(quote, ''));
  return [{ type: 'quote', blocks: blocks(body, depth + 1) }, i];
}

function block(lines: string[], i: number, depth: number): Parsed {
  const line = lines[i];
  if (fence.test(line)) return code(lines, i);
  const title = heading.exec(line);
  if (title) {
    return [{ type: 'heading', level: title[1].length, children: spans(title[2]) }, i + 1];
  }
  if (rule.test(line)) return [{ type: 'rule' }, i + 1];
  if (quote.test(line)) return quoted(lines, i, depth);
  if (item.test(line)) return list(lines, i, depth);
  if (startsTable(lines, i)) return table(lines, i);
  let end = i + 1;
  while (end < lines.length && lines[end].trim() && !startsBlock(lines, end)) end++;
  // Line breaks are kept: agents rely on them.
  return [{ type: 'p', children: spans(lines.slice(i, end).join('\n')) }, end];
}

function blocks(lines: string[], depth: number): Block[] {
  if (depth > maxDepth) {
    return [{ type: 'p', children: [{ type: 'text', text: lines.join('\n') }] }];
  }
  const out: Block[] = [];
  for (let i = 0; i < lines.length;) {
    if (!lines[i].trim()) {
      i++;
      continue;
    }
    const [parsed, next] = block(lines, i, depth);
    out.push(parsed);
    i = next;
  }
  return out;
}

const MD_CACHE_LIMIT = 256;
const mdCache = new Map<string, Block[]>();

export function markdown(text: string, cache = true): Block[] {
  if (cache) {
    const cached = mdCache.get(text);
    if (cached) {
      mdCache.delete(text);
      mdCache.set(text, cached);
      return cached;
    }
  }
  const parsed = blocks(text.replace(/\r/g, '').split('\n'), 0);
  if (cache) {
    mdCache.set(text, parsed);
    if (mdCache.size > MD_CACHE_LIMIT) {
      const oldest = mdCache.keys().next().value;
      if (oldest !== undefined) mdCache.delete(oldest);
    }
  }
  return parsed;
}

// Splits a streaming Markdown message into a stable prefix of completed top-level
// blocks (safe to cache) and the active tail currently being written.
export function splitStableMarkdown(text: string): [string, string] {
  const norm = text.replace(/\r/g, '');
  let activeFence = '';
  let lastSplit = 0;
  let pos = 0;
  const lines = norm.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const open = fence.exec(line)?.[1];
    if (open) {
      if (!activeFence) activeFence = open;
      else if (line.trim().startsWith(activeFence)) activeFence = '';
    } else if (!activeFence && line.trim() === '' && i + 1 < lines.length) {
      const next = lines[i + 1];
      // Avoid splitting inside indented list continuations or blockquotes.
      if (next.trim() !== '' && !/^[ \t>]/.test(next) && !item.test(next)) {
        lastSplit = pos + line.length + 1;
      }
    }
    pos += line.length + 1;
  }
  if (!lastSplit) return ['', norm];
  return [norm.slice(0, lastSplit), norm.slice(lastSplit)];
}
