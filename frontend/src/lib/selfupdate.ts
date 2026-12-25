// Wails wraps a Go error in JSON: only its message is for the person.
export function failure(error: unknown): string {
  let text = error instanceof Error ? error.message : String(error);
  try {
    text = (JSON.parse(text) as { message?: string }).message ?? text;
  } catch {
    // already plain text
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const megabytes = (bytes: number) => (bytes / 1e6).toFixed(1).replace('.', ',');
