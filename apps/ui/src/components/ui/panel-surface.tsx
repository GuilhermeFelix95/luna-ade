import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";

interface PanelSurfaceProps {
  children: ReactNode;
  /** Sidebar tone for rails and lists; the default tone is for the conversation. */
  tone?: "sidebar" | "workspace";
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Rounded card that holds one band of the desktop layout (rail, sessions, conversation, inspector). */
export function PanelSurface({ children, tone = "workspace", style, testID }: PanelSurfaceProps) {
  styles.useVariants({ tone });
  return (
    <View style={[styles.panel, style]} testID={testID}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  panel: {
    overflow: "hidden",
    borderRadius: theme.borderRadius["2xl"],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    variants: {
      tone: {
        sidebar: { backgroundColor: theme.colors.surfaceSidebar },
        workspace: { backgroundColor: theme.colors.surfaceWorkspace },
      },
    },
  },
}));
