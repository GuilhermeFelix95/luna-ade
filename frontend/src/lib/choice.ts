// Where an arrow key takes a choice among count, or undefined for other keys.
export function arrowed(key: string, at: number, count: number) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[key];
  return step && (Math.max(at, 0) + step + count) % count;
}
