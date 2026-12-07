import { describe, expect, test } from "vitest";

import { MutableDaemonConfigPatchSchema, MutableDaemonConfigSchema } from "./messages.js";
import { ProviderOverrideSchema, ProviderLunaToolsPolicySchema } from "./provider-config.js";

describe("provider Luna-tool policy", () => {
  test("accepts arbitrary tool IDs and leaves an empty policy enabled by default", () => {
    expect(
      ProviderLunaToolsPolicySchema.parse({
        disabledTools: ["future_tool", "browser_future_tool"],
      }),
    ).toEqual({
      disabledTools: ["future_tool", "browser_future_tool"],
    });
    expect(ProviderLunaToolsPolicySchema.parse({})).toEqual({});
    expect(ProviderOverrideSchema.parse({}).lunaTools).toBeUndefined();
  });

  test("accepts lunaTools on persisted provider overrides", () => {
    expect(
      ProviderOverrideSchema.parse({
        extends: "claude",
        lunaTools: {
          enabled: false,
          disabledTools: ["create_workspace"],
        },
      }).lunaTools,
    ).toEqual({
      enabled: false,
      disabledTools: ["create_workspace"],
    });
  });

  test("accepts lunaTools when reading and patching mutable daemon providers", () => {
    expect(
      MutableDaemonConfigSchema.parse({
        mcp: { injectIntoAgents: true },
        providers: {
          codex: {
            lunaTools: { enabled: false, disabledTools: ["future_tool"] },
          },
        },
      }).providers.codex?.lunaTools,
    ).toEqual({
      enabled: false,
      disabledTools: ["future_tool"],
    });

    expect(
      MutableDaemonConfigPatchSchema.parse({
        providers: {
          codex: {
            lunaTools: { disabledTools: ["browser_future_tool"] },
          },
        },
      }).providers?.codex?.lunaTools,
    ).toEqual({ disabledTools: ["browser_future_tool"] });
  });
});
