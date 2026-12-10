import { describe, expect, it } from "vitest";
import { isMuseApiKeyConfigured, museApiKeyPatch, museApiKeyRemovalPatch } from "./muse-api-key";

const withKey = (value: string) => ({ providers: { muse: { env: { META_API_KEY: value } } } });

describe("Muse API key config", () => {
  it("is configured only for a non-empty key", () => {
    expect(isMuseApiKeyConfigured(withKey("abc"))).toBe(true);
    expect(isMuseApiKeyConfigured(withKey("   "))).toBe(false);
    expect(isMuseApiKeyConfigured(withKey(""))).toBe(false);
    expect(isMuseApiKeyConfigured({ providers: { muse: {} } })).toBe(false);
    expect(isMuseApiKeyConfigured(null)).toBe(false);
  });

  it("saves the trimmed key under the provider env, touching nothing else", () => {
    expect(museApiKeyPatch("  abc \n")).toEqual({
      providers: { muse: { env: { META_API_KEY: "abc" } } },
    });
  });

  it("removes the key by writing an empty one", () => {
    expect(museApiKeyRemovalPatch()).toEqual({
      providers: { muse: { env: { META_API_KEY: "" } } },
    });
  });
});
