import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";

export interface SignalPose {
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

export interface SignalMotionProps {
  from: SignalPose;
  to: SignalPose;
  /** One pass from `from` to `to`, then it starts over. */
  periodMs: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}
