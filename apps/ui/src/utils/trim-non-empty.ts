export function trimNonEmpty(value: string | null | undefined): string | null {
  return typeof value === "string" ? value.trim() || null : null;
}
