import { useMemo, type ReactNode } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SERIF_SURFACE_DATASET } from "@/styles/code-surface";
import { SERIF_FONT_STACK } from "@/styles/theme";

interface ScreenTitleProps {
  children: ReactNode;
  numberOfLines?: number;
  testID?: string;
  style?: StyleProp<TextStyle>;
}

/**
 * Canonical screen title for use inside `ScreenHeader`. One typography, one
 * color, responsive weight. Leading icons are siblings (HeaderToggleButton,
 * HeaderIconBadge) — never nested inside this component.
 */
export function ScreenTitle({ children, numberOfLines = 1, testID, style }: ScreenTitleProps) {
  const combinedStyle = useMemo(() => [styles.text, style], [style]);
  return (
    <Text
      style={combinedStyle}
      numberOfLines={numberOfLines}
      testID={testID}
      dataSet={SERIF_SURFACE_DATASET}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  text: {
    flexShrink: 1,
    minWidth: 0,
    // Luna redesign (Stitch): screen and project titles are set in the system serif.
    fontFamily: SERIF_FONT_STACK,
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.semibold,
    letterSpacing: -0.2,
    color: theme.colors.foreground,
  },
}));
