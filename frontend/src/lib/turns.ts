type Entry = { seq: number; type: string; text?: string; at?: number };

/** What goes under each finished answer, by the seq of its last item. */
export function answerFooters(items: Entry[], busy: boolean) {
  const footers = new Map<number, { at: number; text: string; durationSec?: number }>();
  let texts: string[] = [];
  let startedAt = 0;
  items.forEach((item, i) => {
    if (item.type === 'user') {
      texts = [];
      startedAt = item.at ?? 0;
    } else if (item.type === 'message' && item.text) {
      texts.push(item.text.trim());
    }
    const next = items[i + 1];
    const ends = next ? next.type === 'user' : !busy;
    if (ends && item.type !== 'user' && texts.length) {
      const endAt = item.at ?? 0;
      const durationSec = startedAt > 0 && endAt > startedAt ? endAt - startedAt : undefined;
      footers.set(item.seq, { at: endAt, text: texts.join('\n\n'), durationSec });
    }
  });
  return footers;
}

/** Compact elapsed duration (e.g. "12s", "1m 24s"). */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem ? `${m}m ${rem}s` : `${m}m`;
}

/** Hour and minute, with the date when it is not today. */
export function stamp(at: number, now = new Date()) {
  if (!at) return '';
  const date = new Date(at * 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  const time = `${two(date.getHours())}:${two(date.getMinutes())}`;
  if (date.toDateString() === now.toDateString()) return time;
  const year = date.getFullYear() === now.getFullYear() ? '' : `/${date.getFullYear()}`;
  return `${two(date.getDate())}/${two(date.getMonth() + 1)}${year} ${time}`;
}
