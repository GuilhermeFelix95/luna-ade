import type { ComponentProps } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { PanelSurface } from "@/components/ui/panel-surface";
import { RailItem } from "@/components/ui/rail-item";

export const COLLAPSED_RAIL_WIDTH = 44;

export interface CollapsedRailItem {
  key: string;
  label: string;
  icon: ComponentProps<typeof RailItem>["icon"];
  onPress: () => void;
}

/** A collapsed panel: a narrow card whose first item expands the panel and the rest jump into it. */
export function CollapsedRail({
  expand,
  items,
  testID,
}: {
  /** Omit when another control already expands the panel. */
  expand?: CollapsedRailItem;
  items: CollapsedRailItem[];
  testID: string;
}) {
  return (
    <PanelSurface tone="sidebar" style={styles.rail} testID={testID}>
      {expand ? (
        <RailItem
          label={expand.label}
          icon={expand.icon}
          onPress={expand.onPress}
          testID={`${testID}-expand`}
        />
      ) : null}
      <View style={styles.items}>
        {items.map((item) => (
          <RailItem
            key={item.key}
            label={item.label}
            icon={item.icon}
            onPress={item.onPress}
            testID={`${testID}-${item.key}`}
          />
        ))}
      </View>
    </PanelSurface>
  );
}

const styles = StyleSheet.create((theme) => ({
  rail: {
    width: COLLAPSED_RAIL_WIDTH,
    alignItems: "center",
    // Clear the window controls that sit over the top-right corner.
    paddingTop: 44,
    paddingBottom: theme.spacing[2],
    gap: theme.spacing[1],
  },
  items: { alignItems: "center", gap: theme.spacing[1] },
}));
