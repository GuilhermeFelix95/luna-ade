// Smooth OpenCode-like streaming reveal: ~48 chars/s in normal prose with very
// gentle acceleration up to large backlogs so paragraphs glide evenly instead
// of rushing across the screen. Returns the next integer slice index plus the
// fractional character carry for jitter-free 60/120 Hz frames.
const BASE_CPS = 35;
const GENTLE_GAIN = 0.09;
const BURST_THRESHOLD = 550;
const BURST_GAIN = 4.6;

export function revealAdvance(
  text: string,
  shown: number,
  carry: number,
  frameMs: number,
): { shown: number; carry: number } {
  const backlog = text.length - shown;
  if (backlog <= 0) return { shown: text.length, carry: 0 };

  const dt = Math.min(Math.max(frameMs, 0), 50) / 1000;
  const burst = backlog > BURST_THRESHOLD ? (backlog - BURST_THRESHOLD) * BURST_GAIN : 0;
  const cps = BASE_CPS + backlog * GENTLE_GAIN + burst;
  const total = carry + cps * dt;
  const step = Math.floor(total);
  if (step <= 0) return { shown, carry: total };

  let next = Math.min(text.length, shown + step);
  const last = text.charCodeAt(next - 1);
  if (last >= 0xd800 && last <= 0xdbff) next++; // never split a surrogate pair
  return { shown: next, carry: next >= text.length ? 0 : total - step };
}
