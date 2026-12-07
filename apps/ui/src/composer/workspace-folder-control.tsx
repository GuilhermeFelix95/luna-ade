import { memo, useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { router } from "expo-router";
import { Check, ChevronDown, Folder, FolderPlus } from "lucide-react-native";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getDesktopHost } from "@/desktop/host";
import { pickDirectory } from "@/desktop/pick-directory";
import { useToast } from "@/contexts/toast-context";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { normalizeWorkspaceDescriptor, useSessionStore } from "@/stores/session-store";
import type { Theme } from "@/styles/theme";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";

const EMPTY_WORKSPACES = new Map<
  string,
  { id: string; name: string; workspaceDirectory: string }
>();

const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const ThemedFolder = withUnistyles(Folder);
const ThemedFolderPlus = withUnistyles(FolderPlus);
const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedCheck = withUnistyles(Check);

const folderLeadingIcon = <ThemedFolder size={13} uniProps={mutedIconMapping} />;
const pickFolderLeadingIcon = <ThemedFolderPlus size={14} uniProps={mutedIconMapping} />;
const folderItemLeadingIcon = <ThemedFolder size={14} uniProps={mutedIconMapping} />;
const checkTrailingIcon = <ThemedCheck size={14} uniProps={mutedIconMapping} />;

function getFolderBasename(directoryPath: string): string {
  const normalized = directoryPath.replace(/[\\/]+$/, "");
  if (!normalized) return directoryPath;
  const parts = normalized.split(/[\\/]/);
  return parts[parts.length - 1] || normalized;
}

export interface WorkspaceFolderControlProps {
  serverId: string;
  cwd: string;
  onDropdownClose?: () => void;
}

export const WorkspaceFolderControl = memo(function WorkspaceFolderControl({
  serverId,
  cwd,
  onDropdownClose,
}: WorkspaceFolderControlProps) {
  const client = useHostRuntimeClient(serverId);
  const toast = useToast();
  const [isOpening, setIsOpening] = useState(false);

  const workspacesMap = useSessionStore(
    (state) => state.sessions[serverId]?.workspaces ?? EMPTY_WORKSPACES,
  );
  const mergeWorkspaces = useSessionStore((state) => state.mergeWorkspaces);

  const folderEntries = useMemo(() => {
    const byDir = new Map<string, { workspaceId: string; name: string; directory: string }>();
    for (const workspace of workspacesMap.values()) {
      const dir = workspace.workspaceDirectory?.trim();
      if (!dir) continue;
      if (!byDir.has(dir)) {
        byDir.set(dir, {
          workspaceId: workspace.id,
          name: getFolderBasename(dir),
          directory: dir,
        });
      }
    }
    return Array.from(byDir.values()).slice(0, 8);
  }, [workspacesMap]);

  const canPickDirectory = typeof getDesktopHost()?.dialog?.open === "function";
  const currentLabel = getFolderBasename(cwd);

  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (!open) {
        onDropdownClose?.();
      }
    },
    [onDropdownClose],
  );

  const handlePickFolder = useCallback(() => {
    if (isOpening || !client) return;
    void (async () => {
      setIsOpening(true);
      try {
        const selectedPath = await pickDirectory();
        if (!selectedPath) return;

        for (const entry of folderEntries) {
          if (entry.directory === selectedPath) {
            router.push(buildHostWorkspaceRoute(serverId, entry.workspaceId));
            return;
          }
        }

        const payload = await client.createWorkspace({
          source: {
            kind: "directory",
            path: selectedPath,
          },
        });
        if (payload.error || !payload.workspace) {
          throw new Error(payload.error ?? "Failed to open folder workspace.");
        }
        const normalized = normalizeWorkspaceDescriptor(payload.workspace);
        mergeWorkspaces(serverId, [normalized]);
        router.push(buildHostWorkspaceRoute(serverId, normalized.id));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Failed to switch folder.");
      } finally {
        setIsOpening(false);
      }
    })();
  }, [client, folderEntries, isOpening, mergeWorkspaces, serverId, toast]);

  if (!cwd.trim()) {
    return null;
  }

  return (
    <DropdownMenu onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger
        style={styles.trigger}
        disabled={isOpening}
        accessibilityLabel={`Pasta: ${currentLabel}`}
        testID="composer-folder-control"
      >
        <View style={styles.triggerContent}>
          {folderLeadingIcon}
          <Text numberOfLines={1} style={styles.triggerLabel}>
            {currentLabel}
          </Text>
          <ThemedChevronDown size={12} uniProps={mutedIconMapping} />
        </View>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" width={260}>
        {folderEntries.map((entry) => (
          <FolderMenuItem
            key={entry.workspaceId}
            serverId={serverId}
            workspaceId={entry.workspaceId}
            label={entry.name}
            isCurrent={entry.directory === cwd}
          />
        ))}
        {canPickDirectory ? (
          <>
            {folderEntries.length > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem
              leading={pickFolderLeadingIcon}
              onSelect={handlePickFolder}
              testID="composer-folder-pick"
            >
              Escolher pasta...
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});

const FolderMenuItem = memo(function FolderMenuItem({
  serverId,
  workspaceId,
  label,
  isCurrent,
}: {
  serverId: string;
  workspaceId: string;
  label: string;
  isCurrent: boolean;
}) {
  const handleSelect = useCallback(() => {
    if (isCurrent) return;
    router.push(buildHostWorkspaceRoute(serverId, workspaceId));
  }, [isCurrent, serverId, workspaceId]);

  return (
    <DropdownMenuItem
      leading={folderItemLeadingIcon}
      trailing={isCurrent ? checkTrailingIcon : undefined}
      onSelect={handleSelect}
      testID={`composer-folder-item-${workspaceId}`}
    >
      {label}
    </DropdownMenuItem>
  );
});

const styles = StyleSheet.create((theme) => ({
  trigger: {
    height: 28,
    maxWidth: 160,
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.full,
    justifyContent: "center",
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  triggerContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minWidth: 0,
  },
  triggerLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: "500",
    flexShrink: 1,
  },
}));
