export function resolveBadgeOuterSpacing(
  embedded: boolean | undefined,
  explicit: boolean | undefined,
  context: boolean,
): boolean {
  return embedded ? true : (explicit ?? context);
}
