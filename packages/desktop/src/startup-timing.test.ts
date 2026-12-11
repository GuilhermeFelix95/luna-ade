import { describe, expect, it, vi } from "vitest";
import { createStartupTiming } from "./startup-timing.js";

describe("startup timing", () => {
  it("records named milestones only when explicitly enabled", () => {
    const write = vi.fn();
    createStartupTiming({ enabled: false, now: () => 123.4, write })("window");
    expect(write).not.toHaveBeenCalled();
    createStartupTiming({ enabled: true, now: () => 123.4, write })("window");
    expect(write).toHaveBeenCalledWith("window", 123);
  });
});
