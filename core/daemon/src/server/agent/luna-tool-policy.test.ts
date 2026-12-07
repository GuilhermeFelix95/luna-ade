import { describe, expect, test } from "vitest";
import type { ProviderLunaToolsPolicy } from "@getluna/protocol/provider-config";

import { isLunaToolEnabled, resolveLunaToolPolicy } from "./luna-tool-policy.js";

describe("Luna tool policy", () => {
  test("defaults to all Luna tools and resolves only the exact provider ID", () => {
    const customPolicy = {
      enabled: true,
      disabledTools: ["list_agents"],
    } satisfies ProviderLunaToolsPolicy;

    expect(
      resolveLunaToolPolicy("custom-claude", {
        claude: { lunaTools: { enabled: false } },
        "custom-claude": { lunaTools: customPolicy },
      }),
    ).toBe(customPolicy);
    expect(resolveLunaToolPolicy("other-custom", { claude: { lunaTools: customPolicy } })).toBe(
      undefined,
    );
    expect(isLunaToolEnabled(undefined, "list_agents")).toBe(true);
  });

  test("applies the provider gate and sparse disabled tools without filtering speak", () => {
    expect(isLunaToolEnabled({ enabled: false }, "list_agents")).toBe(false);
    expect(isLunaToolEnabled({ enabled: false }, "speak")).toBe(true);
    expect(
      isLunaToolEnabled({ enabled: true, disabledTools: ["list_agents"] }, "list_agents"),
    ).toBe(false);
    expect(
      isLunaToolEnabled({ enabled: true, disabledTools: ["list_agents"] }, "create_agent"),
    ).toBe(true);
  });
});
