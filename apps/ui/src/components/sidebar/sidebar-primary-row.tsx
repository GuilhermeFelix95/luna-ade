import { Plus } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { DensityIcon } from "@/components/ui/density-icon";
import { Shortcut } from "@/components/ui/shortcut";
import type { ShortcutKey } from "@/utils/format-shortcut";

interface SidebarPrimaryRowProps {
  label: string;
  onPress: () => void;
  testID?: string;
  shortcutKeys?: ShortcutKey[][] | null;
}

/** The sidebar's one filled call to action: a centered label on the accent fill. */
export function SidebarPrimaryRow({
  label,
  onPress,
  testID,
  shortcutKeys,
}: SidebarPrimaryRowProps) {
  const [isHovered, setIsHovered] = useState(false);
  const handlePointerEnter = useCallback(() => setIsHovered(true), []);
  const handlePointerLeave = useCallback(() => setIsHovered(false), []);

  return (
    <View style={styles.container}>
      <View onPointerEnter={handlePointerEnter} onPointerLeave={handlePointerLeave}>
        <Pressable
          onPress={onPress}
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={label}
          style={styles.button}
        >
          <DensityIcon icon={Plus} size="sm" color="foreground" />
          <Text style={styles.label}>{label}</Text>
          {isHovered && shortcutKeys ? (
            <Shortcut
              chord={shortcutKeys}
              style={styles.shortcutBadge}
              textStyle={styles.shortcutText}
            />
          ) : null}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    paddingHorizontal: theme.spacing[2],
    paddingBottom: theme.spacing[1],
    userSelect: "none",
  },
  button: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  shortcutBadge: {
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  shortcutText: {
    color: theme.colors.foregroundMuted,
  },
}));
