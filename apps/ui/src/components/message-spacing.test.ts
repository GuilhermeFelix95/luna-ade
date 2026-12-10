import { describe, expect, it } from "vitest";
import { resolveBadgeOuterSpacing } from "./message-spacing";

describe("badge outer spacing", () => {
  it("inherits the provider for a standalone badge", () => {
    expect(resolveBadgeOuterSpacing(false, undefined, true)).toBe(true);
    expect(resolveBadgeOuterSpacing(false, false, true)).toBe(false);
    expect(resolveBadgeOuterSpacing(true, false, false)).toBe(true);
  });
});
