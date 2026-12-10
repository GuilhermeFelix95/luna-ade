import { useIsCompactFormFactor } from "@/constants/layout";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SidebarMenuToggle } from "@/components/headers/sidebar-menu-toggle";
import { WorkspaceTabPresentationResolver } from "./workspace-tab-presentation";
import type { WorkspaceTabDescriptor } from "./workspace-tabs-types";

interface WorkspaceHeaderIdentityProps {
  tab: WorkspaceTabDescriptor | null;
  serverId: string;
  workspaceId: string;
}

/** Left side of the conversation header: session title. The branch lives under the composer. */
export function WorkspaceHeaderIdentity({
  tab,
  serverId,
  workspaceId,
}: WorkspaceHeaderIdentityProps) {
  // Desktop sidebars own their expand and collapse buttons, so only a phone needs this one.
  const isCompact = useIsCompactFormFactor();
  return (
    <View style={styles.row}>
      {isCompact ? <SidebarMenuToggle /> : null}
      {tab ? (
        <WorkspaceTabPresentationResolver tab={tab} serverId={serverId} workspaceId={workspaceId}>
          {(presentation) => (
            <Text style={styles.title} numberOfLines={1} testID="workspace-header-title">
              {presentation.label}
            </Text>
          )}
        </WorkspaceTabPresentationResolver>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3], minWidth: 0 },
  title: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
}));
