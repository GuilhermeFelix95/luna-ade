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

const inline: { re: RegExp; node: (m: RegExpExecArray, depth: number) => Inline }[] = [
  { re: /\\([\\`*_~[\]()#+\-.!|>])/y, node: (m) => ({ type: 'text', text: m[1] }) },
  { re: /(`+)([\s\S]*?[^`])\1(?!`)/y, node: (m) => codeSpan(m[2]) },
  { re: /!\[([^\]\n]*)\]\([^)\s]*\)/y, node: (m) => ({ type: 'text', text: m[1] }) },
  {
    re: /\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/y,
    node: (m, d) => ({ type: 'link', url: m[2], children: spans(m[1], d + 1) }),
  },
  {
    re: /\[([^\]\n]+)\]\((file:\/\/\/[^)\s]+)\)/y,
    node: (m, d) => {
      const parsed = parseFileURL(m[2]);
      if (!parsed) return { type: 'text', text: m[0] };
      return { type: 'file', ...parsed, children: spans(m[1], d + 1) };
    },
  },
  {
    re: /\[([^\]\n]+)\]\(([^)\s:]+)\)/y,
    node: (m, d) => ({ type: 'file', path: m[2], children: spans(m[1], d + 1) }),
  },
  {
    re: new RegExp(bare.source, 'y'),
    node: (m) => link(m[0], { type: 'text', text: m[0] }),
  },
  {
    re: /(\*\*|__)(?=\S)([\s\S]*?\S)\1/y,
    node: (m, d) => ({ type: 'strong', children: spans(m[2], d + 1) }),
  },
  {
    re: /~~(?=\S)([\s\S]*?\S)~~/y,
    node: (m, d) => ({ type: 'del', children: spans(m[1], d + 1) }),
  },
  {
    re: /\*(?![\s*])((?:\*\*[^*]+\*\*|[^*])+?)(?<!\s)\*(?!\*)/y,
    node: (m, d) => ({ type: 'em', children: spans(m[1], d + 1) }),
  },
  // "_" inside a word is part of it, as in snake_case.
  {
    re: /(?<![\p{L}\p{N}_])_(?![\s_])([^_]+?)(?<!\s)_(?![\p{L}\p{N}_])/uy,
    node: (m, d) => ({ type: 'em', children: spans(m[1], d + 1) }),
  },
];

// Text that is not Markdown, such as what the user wrote: only its links.
export function linkify(text: string): Inline[] {
  return text
    .split(new RegExp(`(${bare.source})`))
    .map((part, i): Inline =>
      i % 2 ? link(part, { type: 'text', text: part }) : { type: 'text', text: part },
    )
    .filter((node) => node.type !== 'text' || node.text);
}

const plainRun = /[*_~`]+|[\s\S]/y;

export function spans(text: string, depth = 0): Inline[] {
  if (depth > maxDepth) return [{ type: 'text', text }];
  const out: Inline[] = [];
  let plain = '';
  const flush = () => {
    if (plain) out.push({ type: 'text', text: plain });
    plain = '';
  };
  next: for (let i = 0; i < text.length;) {
    for (const rule of inline) {
      rule.re.lastIndex = i;
      const m = rule.re.exec(text);
      if (!m) continue;
      flush();
      out.push(rule.node(m, depth));
      i += m[0].length;
      continue next;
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
    items.push(blocks(body, depth + 1));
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
