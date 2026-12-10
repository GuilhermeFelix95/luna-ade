import { describe, expect, test } from "vitest";
import { validateInstallSpec } from "../../../plugins/plugin-process.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { ClaudeAgentClient } from "./agent.js";

describe("Claude Code installer", () => {
  test("is Anthropic's, on its declared host, and offers no folder or PATH setting", () => {
    const client = new ClaudeAgentClient({ logger: createTestLogger() });
    const install = client.installation.install;
    expect(install?.host).toBe("claude.ai");
    expect(() => validateInstallSpec("claude", install)).not.toThrow();
    expect(install?.installDirEnv).toBeUndefined();
    expect(install?.env).toBeUndefined();
  });
});
