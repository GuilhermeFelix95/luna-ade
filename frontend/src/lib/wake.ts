/**
 * Keeps an agent ready behind the box being typed in. The core does nothing
 * when one already is, so it is only kept from being asked at every key.
 */
export function waker(wake: () => Promise<unknown>, rest = 30_000) {
  let last = -Infinity;
  return (timestamp?: number | Event) => {
    const now = typeof timestamp === 'number' ? timestamp : performance.now();
    if (now - last < rest) return;
    last = now;
    wake().catch(() => {}); // the first message opens it, and says what is wrong
  };
}
