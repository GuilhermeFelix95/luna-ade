// The files of a message being written, each at a mark such as [img1] in it.
import type { Attached, Message } from '../../bindings/luna/internal/core';

export const maxAttachments = 10;

const marker = (file: Attached) => `[${file.mark}]`;

// Only what the text still marks goes with it.
export const marked = (text: string, files: Attached[]) =>
  files.filter((f) => text.includes(marker(f)));

function nextMark(files: Attached[], image: boolean) {
  const kind = image ? 'img' : 'arq';
  const used = files
    .filter((f) => f.mark?.startsWith(kind))
    .map((f) => Number(f.mark?.slice(kind.length)));
  return `${kind}${Math.max(0, ...used) + 1}`;
}

// Puts the new files' marks at the caret, separated by spaces. Over the limit they are refused.
export function addFiles(text: string, files: Attached[], caret: number, added: Attached[]) {
  const room = maxAttachments - marked(text, files).length;
  const taken: Attached[] = [];
  for (const file of added.slice(0, Math.max(0, room))) {
    taken.push({ ...file, mark: nextMark([...files, ...taken], !!file.image) });
  }
  const marks = taken.map(marker).join(' ');
  const before = text.slice(0, caret);
  const after = text.slice(caret);
  const lead = marks && before && !/\s$/.test(before) ? ' ' : '';
  const trail = marks && !/^\s/.test(after) ? ' ' : '';
  const inserted = `${lead}${marks}${trail}`;
  return {
    text: before + inserted + after,
    files: [...files, ...taken],
    caret: caret + inserted.length,
    refused: added.slice(taken.length),
  };
}

export const removeMark = (text: string, file: Attached) => text.replaceAll(marker(file), '');

// A sent message cut where its files go.
export function parts(text: string, files: Attached[]) {
  let rest = text;
  const out: ({ text: string } | { file: Attached })[] = [];
  const left = [...files];
  while (left.length) {
    const places = left.map((f) => rest.indexOf(marker(f)));
    const first = Math.min(...places.filter((i) => i >= 0));
    if (first === Infinity) break;
    const [file] = left.splice(places.indexOf(first), 1);
    if (rest.slice(0, first).trim()) out.push({ text: rest.slice(0, first) });
    out.push({ file });
    rest = rest.slice(first + marker(file).length);
  }
  if (rest.trim()) out.push({ text: rest });
  return out;
}

// Messages handed back join what is in the box, their marks renumbered so that
// none repeats.
export function giveBack(draft: string, files: Attached[], messages: Message[]) {
  let text = draft;
  let all = [...files];
  for (const message of messages) {
    // In two steps: a new mark may be one the message still uses.
    let body = message.text;
    const added: [string, Attached][] = [];
    for (const [i, file] of (message.files ?? []).entries()) {
      const next = { ...file, mark: nextMark(all, !!file.image) };
      body = body.replaceAll(marker(file), `\u0000${i}\u0000`);
      all = [...all, next];
      added.push([`\u0000${i}\u0000`, next]);
    }
    for (const [hole, file] of added) body = body.replaceAll(hole, marker(file));
    text = text ? `${text}\n\n${body}` : body;
  }
  return { text, files: all };
}
