import { memo, useMemo } from "react";
import { View } from "react-native";
import { useIndicatorMotion } from "@/components/indicator-motion";
import { useIndicatorLoop, type IndicatorLoop } from "@/components/indicator-motion/loop.web";
import { getIndicatorSteps } from "@/components/indicator-motion/steps";
import type { SignalMotionProps, SignalPose } from "@/components/signal-motion/types";

function toKeyframe(pose: SignalPose, easing?: string): Keyframe {
  return {
    transform: `translate(${pose.x}px, ${pose.y}px) scale(${pose.scale})`,
    opacity: pose.opacity,
    ...(easing ? { easing } : {}),
  };
}

/** Web signal: one pass of translate, scale and opacity, carried by the compositor. */
export const SignalMotion = memo(function SignalMotion({
  from,
  to,
  periodMs,
  style,
  children,
}: SignalMotionProps) {
  const moving = useIndicatorMotion() === "moving";
  const loop = useMemo<IndicatorLoop>(
    () => ({
      keyframes: [toKeyframe(from, `steps(${getIndicatorSteps(periodMs)})`), toKeyframe(to)],
      durationMs: periodMs,
      phase: "shared",
    }),
    [from, to, periodMs],
  );
  const ref = useIndicatorLoop(moving ? loop : null);
  return (
    <View ref={ref} style={style}>
      {children}
    </View>
  );
});
