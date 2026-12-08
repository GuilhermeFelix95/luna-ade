import type { ComboboxOption } from "@/components/ui/combobox";

export interface BranchDetail {
  name: string;
  hasLocal?: boolean;
  hasRemote?: boolean;
}

// Local branches first, then remote-only ones tagged with `remoteLabel`. A branch that exists
// both locally and on the remote is listed once, as local.
export function buildBranchOptions(
  branches: string[],
  details: BranchDetail[] | undefined,
  remoteLabel: string,
): ComboboxOption[] {
  if (!details) return branches.map((name) => ({ id: name, label: name }));
  const local: ComboboxOption[] = [];
  const remote: ComboboxOption[] = [];
  for (const detail of details) {
    const isRemoteOnly = detail.hasRemote === true && detail.hasLocal === false;
    if (isRemoteOnly) {
      remote.push({ id: detail.name, label: detail.name, description: remoteLabel });
    } else {
      local.push({ id: detail.name, label: detail.name });
    }
  }
  return [...local, ...remote];
}
