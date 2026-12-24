// File names written by an agent, and the links between files.

// Something that looks like a path to a file: it ends in an extension. Only
// names that exist in the session's folder become clickable.
const path =
  /\/?(?:[\p{L}\p{N}_.~-]+\/)*[\p{L}\p{N}_.-]*[\p{L}\p{N}_-]\.[A-Za-z0-9]{1,8}(?![\p{L}\p{N}_/])/u;
const inCode = /`([^`\n]{1,200})`/g;

// Splits text so that the odd parts are the possible names.
export const splitNames = (text: string) => text.split(new RegExp(`(${path.source})`, 'u'));

// Every possible name in a text, including what is written as code, which may
// have spaces or no extension.
export function namesIn(text: string): string[] {
  const code = [...text.matchAll(inCode)].map((m) => m[1]);
  return [...code, ...splitNames(text).filter((_, i) => i % 2)];
}

// Names inside the folder read better without it in front, and a folder with
// spaces in its path would otherwise cut them.
export const withoutFolder = (text: string, folder: string) =>
  folder ? text.replaceAll(`${folder}/`, '') : text;

// Where a link written in the file `from` points to. Undefined: outside the
// folder, or only a place in the same file.
export function linkTarget(from: string, href: string): string | undefined {
  const target = href.split('#')[0];
  if (!target) return;
  const parts = target.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const part of target.split('/')) {
    if (part === '..') {
      if (!parts.pop()) return;
    } else if (part && part !== '.') {
      parts.push(part);
    }
  }
  return parts.join('/') || undefined;
}
