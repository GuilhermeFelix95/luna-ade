import { memo, useMemo } from "react";
import { View } from "react-native";
import { useIndicatorMotion } from "@/components/indicator-motion";
import { useIndicatorLoop, type IndicatorLoop } from "@/components/indicator-motion/loop.web";
import { getIndicatorSteps } from "@/components/indicator-motion/steps";
import { buildSignalStops } from "@/components/signal-motion/stops";
import type { SignalMotionProps, SignalPose } from "@/components/signal-motion/types";

function toKeyframe(pose: SignalPose, offset: number, easing: string): Keyframe {
  return {
    offset,
    transform: `translate(${pose.x}px, ${pose.y}px) scale(${pose.scale}, ${pose.scaleY ?? pose.scale})`,
    opacity: pose.opacity,
    easing,
  };
}

/** Web signal: one pass of translate, scale and opacity, carried by the compositor. */
export const SignalMotion = memo(function SignalMotion({
  from,
  to,
  periodMs,
  via,
  shift = 0,
  steps,
  style,
  children,
}: SignalMotionProps) {
  const moving = useIndicatorMotion() === "moving";
  const loop = useMemo<IndicatorLoop>(() => {
    const easing = via?.length ? "linear" : `steps(${steps ?? getIndicatorSteps(periodMs)})`;
    return {
      keyframes: buildSignalStops({ from, to, via, shift }).map((stop) =>
        toKeyframe(stop.pose, stop.offset, easing),
      ),
      durationMs: periodMs,
      phase: "shared",
    };
  }, [from, to, via, periodMs, shift, steps]);
  const ref = useIndicatorLoop(moving ? loop : null);
  return (
    <View ref={ref} style={style}>
      {children}
    </View>
  );
});
