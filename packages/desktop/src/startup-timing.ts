/** Optional, content-free timing markers for profiling the desktop startup path. */
export function createStartupTiming(input: {
  enabled: boolean;
  now: () => number;
  write: (name: string, milliseconds: number) => void;
}): (name: string) => void {
  if (!input.enabled) return () => {};
  return (name) => input.write(name, Math.round(input.now()));
}
