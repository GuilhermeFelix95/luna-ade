import type { ComponentProps } from "react";
import { DensityIcon } from "@/components/ui/density-icon";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";

interface RailItemProps {
  label: string;
  icon: ComponentProps<typeof DensityIcon>["icon"];
  onPress: () => void;
  testID: string;
  selected?: boolean;
}

/** One icon destination in a vertical rail; the label is the tooltip and accessibility name. */
export function RailItem({ label, icon, onPress, testID, selected = false }: RailItemProps) {
  return (
    <ToolbarButton
      label={label}
      tooltipSide="right"
      testID={testID}
      selected={selected}
      onPress={onPress}
    >
      <DensityIcon icon={icon} size="md" color={selected ? "foreground" : "foregroundMuted"} />
    </ToolbarButton>
  );
}
