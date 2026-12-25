type Entry = { seq: number; type: string; text?: string; at?: number };

/** What goes under each finished answer, by the seq of its last item. */
export function answerFooters(items: Entry[], busy: boolean) {
  const footers = new Map<number, { at: number; text: string }>();
  let texts: string[] = [];
  items.forEach((item, i) => {
    if (item.type === 'user') texts = [];
    else if (item.type === 'message' && item.text) texts.push(item.text.trim());
    const next = items[i + 1];
    const ends = next ? next.type === 'user' : !busy;
    if (ends && item.type !== 'user' && texts.length) {
      footers.set(item.seq, { at: item.at ?? 0, text: texts.join('\n\n') });
    }
  });
  return footers;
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
