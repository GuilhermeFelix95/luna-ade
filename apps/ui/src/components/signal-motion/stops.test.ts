import { describe, expect, it } from "vitest";
import { buildSignalStops } from "./stops";
import type { SignalPose } from "./types";

const FROM: SignalPose = { x: 0, y: 0, scale: 1, opacity: 1 };
const TO: SignalPose = { x: 100, y: 40, scale: 3, opacity: 0 };

describe("buildSignalStops", () => {
  it("runs from the first pose to the last with no shift", () => {
    expect(buildSignalStops({ from: FROM, to: TO, shift: 0 })).toEqual([
      { offset: 0, pose: FROM },
      { offset: 1, pose: TO },
    ]);
  });

  it("starts part-way along and wraps, so two signals can follow each other", () => {
    const stops = buildSignalStops({ from: FROM, to: TO, shift: 0.5 });
    const half = { x: 50, y: 20, scale: 2, opacity: 0.5, scaleY: 2 };
    expect(stops).toEqual([
      { offset: 0, pose: half },
      { offset: 0.5, pose: TO },
      { offset: 0.5, pose: FROM },
      { offset: 1, pose: half },
    ]);
  });

  it("interpolates the vertical stretch when a pose has one", () => {
    const stops = buildSignalStops({
      from: { ...FROM, scaleY: 1 },
      to: { ...TO, scaleY: 2 },
      shift: 0.5,
    });
    expect(stops[0]!.pose.scaleY).toBe(1.5);
  });

  it("keeps offsets non-decreasing", () => {
    for (const shift of [0, 0.25, 0.5, 0.9]) {
      const offsets = buildSignalStops({ from: FROM, to: TO, shift }).map((s) => s.offset);
      expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    }
  });
});
