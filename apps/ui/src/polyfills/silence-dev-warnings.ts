/**
 * Filters noisy Metro require-cycle warnings during development so real warnings
 * and errors remain visible in both Metro and Electron logs.
 */
export function silenceDevWarnings(): void {
  if (typeof __DEV__ === "undefined" || !__DEV__) {
    return;
  }
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    const first = args[0];
    if (typeof first === "string" && first.startsWith("Require cycle:")) {
      return;
    }
    originalWarn.apply(console, args);
  };
}
