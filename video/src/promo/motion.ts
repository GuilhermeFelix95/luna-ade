import { Easing, interpolate } from "remotion";

/** Eased 0..1 between two frames. Fast start, long settle. */
export const ease = (frame: number, from: number, to: number) =>
  interpolate(frame, [from, to], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
