// How the agent's steps read in the thread: a friendly name for each tool call,
// repeated ones joined and each stretch of work gathered into one block.

export type Action =
  | 'think'
  | 'read'
  | 'open'
  | 'edit'
  | 'write'
  | 'list'
  | 'search'
  | 'fetch'
  | 'test'
  | 'build'
  | 'run'
  | 'use'
  | 'ask'
  | 'other';

export type Step = { action: Action; object: string; command: string };

type Tool = { title?: string; input?: string };

const base = (path: string) => path.replace(/\/+$/, '').split('/').pop() ?? path;

function parse(input = ''): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(input);
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const string = (value: unknown) => (typeof value === 'string' ? value : '');

function asked(questions: unknown) {
  const [one] = Array.isArray(questions) ? questions : [];
  return string(one?.header) || string(one?.question);
}

// The program a shell line is really about: not the folder change, the
// variables or the separators in front of it.
function program(command: string) {
  const parts = command.split(/&&|\|\||[;\n|]/).map((p) => p.trim().replace(/^(\w+=\S*\s+)+/, ''));
  return parts.find((p) => p && !/^(cd|export|set|echo|date|\w+=\S*)(\s|$)/.test(p)) ?? command;
}

function shell(command: string): Step {
  const line = program(command);
  const [name, sub = ''] = line.split(/\s+/);
  const step = (action: Action, object = '') => ({ action, object, command });
  const written = /^cat\s.*?>\s*(\S+)/.exec(line);
  if (written) return step('write', base(written[1]));
  if (
    /^((npm|pnpm|yarn|bun)( run)? test|go test|cargo test|make test|pytest|node --test)\b/.test(
      line,
    )
  )
    return step('test');
  if (/^((npm|pnpm|yarn|bun)( run)? build|go build|cargo build|make( build)?$)/.test(line))
    return step('build');
  if (/^(grep|rg|find)$/.test(name) || line.startsWith('git grep')) return step('search');
  if (name === 'ls' || name === 'tree') return step('list');
  if (/^(cat|head|tail|sed -n)\b/.test(line)) {
    const file = line.split(/\s+/).findLast((w) => /^[\w./~-]*\.\w+$/.test(w));
    if (file) return step('read', base(file));
  }
  const two = /^(git|gh|go|npm|make|cargo|docker)$/.test(name) && /^[a-z][\w:-]*$/.test(sub);
  return step('run', two ? `${name} ${sub}` : base(name));
}

export function describe(tool: Tool, folder = ''): Step {
  const title = (tool.title ?? '').trim();
  const input = parse(tool.input);
  const command = string(input.command) || string(input.CommandLine);
  if (command) return shell(command);

  const path = string(input.path) || string(input.Path) || string(input.file_path);
  const query = string(input.query);
  const url = string(input.url);
  const [first = '', ...rest] = title.split(/\s+/);
  const after = rest.join(' ').replace(/ \(.*\)$/, '');
  const step = (action: Action, object = '') => ({ action, object, command: '' });
  const file = () => base(path || (folder ? after.replace(`${folder}/`, '') : after));

  // OpenCode sends the bare tool name as the title.
  if (first === 'read') return step('read', file());
  if (first === 'write') return step('write', file());
  if (first === 'edit') return step('edit', file());
  // Its command only arrives with the next update.
  if (title === 'shell' || title === 'bash') return step('run');
  if (first === 'question') return step('ask', asked(input.questions));
  // Its code mode: name the tool the code calls.
  if (first === 'execute') {
    const called = /tools(?:\.\w+|\[["'][\w-]+["']\])(?:\?\.|\.)(\w+)/.exec(string(input.code));
    return step('use', called?.[1] ?? '');
  }

  if (first === 'read_file' || first === 'Read') return step('read', file());
  if (first === 'File') return step('StartLine' in input ? 'read' : 'open', file());
  if (first === 'edit_file' || first === 'Edit') return step('edit', file());
  if (first === 'write_file' || first === 'Write') return step('write', file());
  if (first === 'list_files') return step('list', path && base(path));
  if (first === 'search_files' || first === 'websearch' || first === 'Search')
    return step('search', query ? `“${query}”` : after);
  if (first === 'webfetch' || first === 'Fetch') {
    const address = url || after;
    return step('fetch', URL.canParse(address) ? new URL(address).host : address);
  }
  if (first === 'Run' && /^\w+$/.test(after)) return step('use', after);
  if (title.startsWith('MCP Tool ')) return step('use', title.slice('MCP Tool '.length));
  const mcp = /^[\w-]+: (\w+)$/.exec(title);
  if (mcp) return step('use', mcp[1].replace(/^plugin__.*__/, ''));
  if (/^([a-z./~]|[A-Z_]+=)/.test(title) && title.includes(' ')) return shell(title);
  return step('other', title);
}

type Entry = {
  seq: number;
  type: string;
  status?: string;
  title?: string;
  input?: string;
  images?: unknown[];
};

export type Joined<T> = { item: T; seqs: number[]; count: number };

// One row of the thread: a message as it is, or the steps of a stretch of work.
export type Row<T> =
  | { kind: 'item'; key: number; item: T }
  | { kind: 'steps'; key: number; steps: Joined<T>[] };

const isStep = (item: Entry) => item.type === 'tool' || item.type === 'thought';

// Only finished reads of the same file are joined: nothing is lost by it.
function joins(a: Entry, b: Entry) {
  if (a.type !== 'tool' || b.type !== 'tool' || a.images?.length || b.images?.length) return false;
  if (a.status !== 'completed' || b.status !== 'completed') return false;
  const [one, two] = [describe(a), describe(b)];
  return (
    (one.action === 'read' || one.action === 'open') &&
    one.action === two.action &&
    a.title === b.title &&
    a.input === b.input
  );
}

/** The thread as shown. `hidden` types don't break a stretch of steps. */
export function timeline<T extends Entry>(items: T[], hidden: string[] = []): Row<T>[] {
  const rows: Row<T>[] = [];
  let run: Joined<T>[] | null = null;
  for (const item of items) {
    if (hidden.includes(item.type)) continue;
    if (!isStep(item)) {
      run = null;
      rows.push({ kind: 'item', key: item.seq, item });
      continue;
    }
    if (!run) {
      run = [];
      rows.push({ kind: 'steps', key: item.seq, steps: run });
    }
    const last = run.at(-1);
    if (last && joins(last.item, item)) {
      run[run.length - 1] = { item, seqs: [...last.seqs, item.seq], count: last.count + 1 };
    } else run.push({ item, seqs: [item.seq], count: 1 });
  }
  return rows;
}
