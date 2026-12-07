import { requireNativeView } from "expo";
import { useCallback, useMemo } from "react";
import type { StyleProp, ViewStyle } from "react-native";

import type { LunaTerminalCellMetrics, LunaTerminalFrame, LunaTerminalTheme } from "./contract";
import { encodeTerminalCustomGlyphs, type LunaTerminalCustomGlyph } from "./custom-glyphs";
import { encodeTerminalFrame, type NativeLunaTerminalFrame } from "./frame-encoding";

export * from "./contract";

export interface LunaTerminalViewProps {
  frame: LunaTerminalFrame;
  theme: LunaTerminalTheme;
  fontFamily: string;
  /** Font size in points after the system font scale is applied. */
  fontSize: number;
  onCellMetrics?: (metrics: LunaTerminalCellMetrics) => void;
  style?: StyleProp<ViewStyle>;
}

interface NativeLunaTerminalViewProps extends Omit<
  LunaTerminalViewProps,
  "frame" | "onCellMetrics"
> {
  frame: NativeLunaTerminalFrame;
  customGlyphs: LunaTerminalCustomGlyph[];
  onCellMetrics?: (event: { nativeEvent: LunaTerminalCellMetrics }) => void;
}

const NativeLunaTerminalView = requireNativeView<NativeLunaTerminalViewProps>("LunaTerminal");
const CUSTOM_GLYPHS = encodeTerminalCustomGlyphs();

export function LunaTerminalView({ frame, onCellMetrics, ...props }: LunaTerminalViewProps) {
  const nativeFrame = useMemo(() => encodeTerminalFrame(frame), [frame]);
  const handleCellMetrics = useCallback(
    (event: { nativeEvent: LunaTerminalCellMetrics }) => onCellMetrics?.(event.nativeEvent),
    [onCellMetrics],
  );
  return (
    <NativeLunaTerminalView
      {...props}
      frame={nativeFrame}
      customGlyphs={CUSTOM_GLYPHS}
      onCellMetrics={handleCellMetrics}
    />
  );
}
