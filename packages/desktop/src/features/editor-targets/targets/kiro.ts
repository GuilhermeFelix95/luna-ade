import { gotoArgs } from "../launch-args.js";
import type { EditorTarget } from "../target.js";

const COMMANDS = ["kiro"] as const;

export const kiroTarget: EditorTarget = {
  id: "kiro",
  async describe() {
    return {
      id: this.id,
      label: "Kiro",
      kind: "editor",
      icon: { kind: "symbol", name: "terminal" },
    };
  },
  async isInstalled(runtime) {
    return runtime.resolveCommand(COMMANDS) !== null;
  },
  async launch(input, runtime) {
    const command = runtime.resolveCommand(COMMANDS);
    if (!command) throw new Error("Kiro is not installed");
    await runtime.spawnDetached({ command, args: ["ide", ...gotoArgs(input)] });
  },
};
