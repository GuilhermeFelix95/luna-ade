import { texts } from './texts.ts';

export function decodeBase64(data: string): Uint8Array {
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
}

export function folderName(path: string): string {
  return path.split('/').filter(Boolean).pop() ?? path;
}

// Maps the stable error codes of specs/api.md to what the user reads.
export function startErrorText(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('agent_not_found')) return texts.agentNotFound;
  return texts.startFailed(message);
}
