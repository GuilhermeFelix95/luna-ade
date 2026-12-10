import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";

export interface SignalPose {
  x: number;
  y: number;
  scale: number;
  /** Vertical stretch when it differs from `scale`. */
  scaleY?: number;
  opacity: number;
}

export interface SignalMotionProps {
  from: SignalPose;
  to: SignalPose;
  /** One pass from `from` to `to`, then it starts over. */
  periodMs: number;
  /** Poses between `from` and `to`, evenly spaced in time, so the path can bend. */
  via?: readonly SignalPose[];
  /** Starts the pass this fraction of the way along and wraps, so a second signal can trail. */
  shift?: number;
  /** Holds each position for a whole step, e.g. 2 for a flicker. Default: the indicator step grid. */
  steps?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}
