import { describe, expect, it } from "vitest";
import { shouldShowHostPicker } from "./host-picker-visibility";

describe("new workspace host picker visibility", () => {
  it("keeps the local host implicit when it is the only destination", () => {
    expect(shouldShowHostPicker(1)).toBe(false);
  });

  it("shows the picker when there is a choice of destinations", () => {
    expect(shouldShowHostPicker(2)).toBe(true);
  });
});
