import { memo, useMemo } from "react";
import { Animated } from "react-native";
import { useIndicatorMotion } from "@/components/indicator-motion";
import { sharedIndicatorClock, useRunningClock } from "@/components/indicator-motion/clock";
import { getIndicatorSteps } from "@/components/indicator-motion/steps";
import { buildSignalStops } from "@/components/signal-motion/stops";
import type { SignalMotionProps } from "@/components/signal-motion/types";

// Interpolation needs strictly rising inputs; a jump is a step one millisecond long.
const JUMP_MS = 1;

/** Native signal: the native animation driver moves it; see `indicator-motion/clock.ts`. */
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
  const motion = useIndicatorMotion();
  useRunningClock(sharedIndicatorClock, motion === "moving");
  const animated = useMemo(() => {
    const cycle = sharedIndicatorClock.cycle(periodMs, {
      steps: steps ?? getIndicatorSteps(periodMs),
    });
    const stops = buildSignalStops({ from, to, via, shift });
    const inputRange = stops.map((stop, index) => {
      const previous = index > 0 ? stops[index - 1]!.offset * periodMs : -1;
      return Math.max(stop.offset * periodMs, previous + JUMP_MS);
    });
    inputRange[inputRange.length - 1] = Math.max(
      periodMs,
      inputRange[inputRange.length - 2]! + JUMP_MS,
    );
    const range = (pick: (pose: (typeof stops)[number]["pose"]) => number) =>
      cycle.interpolate({ inputRange, outputRange: stops.map((stop) => pick(stop.pose)) });
    return {
      opacity: range((pose) => pose.opacity),
      transform: [
        { translateX: range((pose) => pose.x) },
        { translateY: range((pose) => pose.y) },
        { scaleX: range((pose) => pose.scale) },
        { scaleY: range((pose) => pose.scaleY ?? pose.scale) },
      ],
    };
  }, [from, to, via, periodMs, shift, steps]);
  const resting = {
    opacity: from.opacity,
    transform: [
      { translateX: from.x },
      { translateY: from.y },
      { scaleX: from.scale },
      { scaleY: from.scaleY ?? from.scale },
    ],
  };
  return (
    <Animated.View style={[style, motion === "resting" ? resting : animated]}>
      {children}
    </Animated.View>
  );
});
