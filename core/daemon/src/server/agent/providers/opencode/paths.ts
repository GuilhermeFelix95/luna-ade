import path from "node:path";

import { resolveLunaHome } from "../../../luna-home.js";

const OPENCODE_HOME_DIRNAME = "opencode-home";

export function resolveOpenCodeHomeDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(resolveLunaHome(env), OPENCODE_HOME_DIRNAME);
}
