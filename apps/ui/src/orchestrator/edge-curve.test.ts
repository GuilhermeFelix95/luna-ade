import { describe, expect, it } from "vitest";
import { curvePathD, curvePoint } from "./edge-curve";

const EDGE = { x1: 100, y1: 0, x2: 20, y2: 80 };

describe("edge curve", () => {
  it("starts and ends exactly on the edge ends", () => {
    expect(curvePoint(EDGE, 0)).toEqual({ x: 100, y: 0 });
    expect(curvePoint(EDGE, 1)).toEqual({ x: 20, y: 80 });
  });

  it("leaves and arrives vertically, bowing between the ends", () => {
    const early = curvePoint(EDGE, 0.1);
    expect(Math.abs(early.x - 100)).toBeLessThan(Math.abs(early.y));
    const mid = curvePoint(EDGE, 0.5);
    expect(mid).toEqual({ x: 60, y: 40 });
  });

  it("describes the same curve as an SVG path", () => {
    expect(curvePathD(EDGE)).toBe("M100 0 C100 40 20 40 20 80");
  });
});
