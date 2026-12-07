/** The local host is implicit; expose the picker when another destination is available. */
export function shouldShowHostPicker(hostCount: number): boolean {
  return hostCount > 1;
}
