// How much of a growing text is on screen after one frame: what has arrived is
// shown before `left` runs out, never slower than 200 characters a second.
export function revealStep(text: string, shown: number, frame: number, left: number) {
  const backlog = text.length - shown;
  const step = Math.ceil(Math.max((backlog * frame) / Math.max(left, frame), frame * 0.2));
  let next = Math.min(text.length, shown + step);
  const last = text.charCodeAt(next - 1);
  if (last >= 0xd800 && last <= 0xdbff) next++; // half of a surrogate pair
  return next;
}
