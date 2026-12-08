import { describe, expect, it } from "vitest";
import { getModelMeters } from "./model-meters";

describe("getModelMeters", () => {
  it("returns the curated speed and reasoning levels for a known model", () => {
    expect(getModelMeters("claude-haiku-5-5")).toEqual({ speed: 4, reasoning: 2 });
  });

  it("returns null for a model outside the curated table, so the card draws no meter", () => {
    expect(getModelMeters("sonnet")).toBeNull();
  });

  it("returns null for object property names instead of inherited values", () => {
    expect(getModelMeters("constructor")).toBeNull();
    expect(getModelMeters("__proto__")).toBeNull();
  });
});
