import { memo, useMemo } from "react";
import { Animated } from "react-native";
import { useIndicatorMotion } from "@/components/indicator-motion";
import { sharedIndicatorClock, useRunningClock } from "@/components/indicator-motion/clock";
import { getIndicatorSteps } from "@/components/indicator-motion/steps";
import type { SignalMotionProps } from "@/components/signal-motion/types";

/** Native signal: the native animation driver moves it; see `indicator-motion/clock.ts`. */
export const SignalMotion = memo(function SignalMotion({
  from,
  to,
  periodMs,
  style,
  children,
}: SignalMotionProps) {
  const motion = useIndicatorMotion();
  useRunningClock(sharedIndicatorClock, motion === "moving");
  const animated = useMemo(() => {
    const cycle = sharedIndicatorClock.cycle(periodMs, { steps: getIndicatorSteps(periodMs) });
    const range = (a: number, b: number) =>
      cycle.interpolate({ inputRange: [0, periodMs], outputRange: [a, b] });
    return {
      opacity: range(from.opacity, to.opacity),
      transform: [
        { translateX: range(from.x, to.x) },
        { translateY: range(from.y, to.y) },
        { scale: range(from.scale, to.scale) },
      ],
    };
  }, [from, to, periodMs]);
  const resting = {
    opacity: from.opacity,
    transform: [{ translateX: from.x }, { translateY: from.y }, { scale: from.scale }],
  };
  return (
    <Animated.View style={[style, motion === "resting" ? resting : animated]}>
      {children}
    </Animated.View>
  );
});
