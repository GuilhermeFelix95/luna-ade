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

function poseAlong(poses: readonly SignalPose[], t: number): SignalPose {
  const last = poses.length - 1;
  const index = Math.min(Math.floor(t * last), last - 1);
  return poseAt(poses[index]!, poses[index + 1]!, t * last - index);
}

/**
 * The poses of one loop, in order. `via` poses sit at even offsets between `from` and `to`, so a
 * path can bend. A shift starts the pass part-way along and wraps, so a second signal on the same
 * path can trail the first without a timer of its own.
 */
export function buildSignalStops(input: {
  from: SignalPose;
  to: SignalPose;
  via?: readonly SignalPose[];
  shift: number;
}): SignalStop[] {
  const poses = [input.from, ...(input.via ?? []), input.to];
  const last = poses.length - 1;
  const offsetOf = (index: number) => index / last;
  const { shift } = input;
  if (shift <= 0) return poses.map((pose, index) => ({ offset: offsetOf(index), pose }));
  const ahead = poses
    .map((pose, index) => ({ offset: offsetOf(index) - shift, pose }))
    .filter((stop) => stop.offset > 0);
  const behind = poses
    .map((pose, index) => ({ offset: offsetOf(index) + 1 - shift, pose }))
    .filter((stop) => stop.offset < 1);
  return [
    { offset: 0, pose: poseAlong(poses, shift) },
    ...ahead,
    ...behind,
    { offset: 1, pose: poseAlong(poses, shift) },
  ];
}
