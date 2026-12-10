import { describe, expect, it } from "vitest";
import { AGENT_PROVIDER_DEFINITIONS } from "./provider-manifest.js";

describe("provider manifest links", () => {
  it("points every provider's documentation at its own vendor, not luna.sh", () => {
    for (const provider of AGENT_PROVIDER_DEFINITIONS) {
      if (!provider.docsUrl) continue;
      const host = new URL(provider.docsUrl).hostname;
      expect(host, provider.id).not.toMatch(/(^|\.)luna\.sh$/);
    }
  });
});
