import path from "node:path";
import { normalizePathForIdentity } from "../utils/path.js";
import { DaemonStateGuard } from "./daemon-state-guard.js";
import { expandUserPath, resolvePathFromBase } from "./path-utils.js";

const PRIVATE_DIRECTORIES = new Set([
  ".ssh",
  ".aws",
  ".azure",
  ".kube",
  ".docker",
  ".gnupg",
  ".secrets",
  "secrets",
]);
const PRIVATE_FILENAMES = new Set([
  ".npmrc",
  ".pypirc",
  ".netrc",
  "_netrc",
  ".git-credentials",
  "credentials",
  "credentials.json",
  "secrets.json",
  "environ",
  "environment",
  ".profile",
  ".bashrc",
  ".bash_profile",
  ".zshrc",
  ".zshenv",
]);

function isPrivatePath(value: string): boolean {
  const segments = value.replaceAll("\\", "/").toLowerCase().split("/");
  return segments.some(
    (segment, index) =>
      PRIVATE_DIRECTORIES.has(segment) ||
      PRIVATE_FILENAMES.has(segment) ||
      /^\.env(?:$|[.:-])/.test(segment) ||
      /\.(?:key|pem|p12|pfx)$/.test(segment) ||
      (segment === ".config" && segments[index + 1] === "gcloud") ||
      (segment === ".git" && segments[index + 1] === "config") ||
      (index > 0 && segment.includes(":")),
  );
}

interface FileOperationInput {
  cwd: string;
  path?: string;
  parentPath?: string;
  name?: string;
}

/** Direct file API boundary only. Arbitrary local execution is outside this policy. */
export class MuseConnectorFilePolicy {
  private readonly daemonState: DaemonStateGuard;

  constructor(lunaHome: string) {
    this.daemonState = new DaemonStateGuard({ lunaHome });
  }

  isAllowed(cwd: string, relativePath = ""): boolean {
    const absolute = resolvePathFromBase(expandUserPath(cwd), relativePath);
    if (isPrivatePath(absolute) || isPrivatePath(normalizePathForIdentity(absolute))) return false;
    return !this.daemonState.reachesDaemonState({ cwd, relativePath });
  }

  allowsOperation(input: FileOperationInput): boolean {
    const source = input.path ?? input.parentPath ?? "";
    if (!this.isAllowed(input.cwd, source)) return false;
    if (!input.name) return true;
    const parent = input.path ? path.dirname(input.path) : (input.parentPath ?? "");
    return this.isAllowed(input.cwd, path.join(parent, input.name));
  }

  filterListing(cwd: string, relativePath: string, result: unknown): unknown {
    const listing = result as { entries: Array<{ name: string; path: string }> };
    return {
      ...listing,
      entries: listing.entries.filter((entry) =>
        this.isAllowed(cwd, entry.path || path.join(relativePath, entry.name)),
      ),
    };
  }
}
