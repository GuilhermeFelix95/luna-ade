import type { SignalPose } from "./types";

export interface SignalStop {
  offset: number;
  pose: SignalPose;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function poseAt(from: SignalPose, to: SignalPose, t: number): SignalPose {
  return {
    x: lerp(from.x, to.x, t),
    y: lerp(from.y, to.y, t),
    scale: lerp(from.scale, to.scale, t),
    opacity: lerp(from.opacity, to.opacity, t),
    scaleY: lerp(from.scaleY ?? from.scale, to.scaleY ?? to.scale, t),
  };
}

/**
 * The poses of one loop, in order. A shift starts the pass part-way along and wraps, so a second
 * signal on the same path can trail the first without a timer of its own.
 */
export function buildSignalStops(input: {
  from: SignalPose;
  to: SignalPose;
  shift: number;
}): SignalStop[] {
  const { from, to, shift } = input;
  if (shift <= 0) {
    return [
      { offset: 0, pose: from },
      { offset: 1, pose: to },
    ];
  }
  const start = poseAt(from, to, shift);
  return [
    { offset: 0, pose: start },
    { offset: 1 - shift, pose: to },
    { offset: 1 - shift, pose: from },
    { offset: 1, pose: start },
  ];
}
