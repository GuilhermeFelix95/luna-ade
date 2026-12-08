import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { GitBranch } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { Theme } from "@/styles/theme";
import {
  Combobox,
  ComboboxItem,
  type ComboboxDesktopPlacement,
  type ComboboxProps,
} from "@/components/ui/combobox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useToast } from "@/contexts/toast-context";
import { useBranchSwitcher } from "@/hooks/use-branch-switcher";
import { Button } from "@/components/ui/button";
import { EditingTextInput } from "@/components/ui/text-input";
import { ToolbarLabelSelectTrigger } from "@/components/ui/toolbar-label-trigger";

interface BranchSwitcherProps {
  currentBranchName: string | null;
  serverId: string;
  workspaceId: string;
  workspaceDirectory: string | null;
  isGitCheckout: boolean;
  hasActiveAgents?: boolean;
  desktopPlacement?: ComboboxDesktopPlacement;
  testID?: string;
}

const foregroundMutedIconColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});
const ThemedGitBranch = withUnistyles(GitBranch);

export function BranchSwitcher({
  currentBranchName,
  serverId,
  workspaceId,
  workspaceDirectory,
  isGitCheckout,
  hasActiveAgents = false,
  desktopPlacement = "bottom-start",
  testID = "workspace-header-branch-switcher",
}: BranchSwitcherProps) {
  const { t } = useTranslation();
  const anchorRef = useRef<View>(null);
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const toast = useToast();
  const queryClient = useQueryClient();

  const {
    branchOptions,
    isLoadingBranches,
    isFetchingBranches,
    branchError,
    isOpen,
    setIsOpen,
    handleBranchSelect,
    handleCreateBranch,
  } = useBranchSwitcher({
    client,
    normalizedServerId: serverId,
    normalizedWorkspaceId: workspaceId,
    workspaceDirectory,
    currentBranchName,
    isGitCheckout,
    isConnected,
    hasActiveAgents,
    toast,
    queryClient,
  });

  const handleOpen = useCallback(() => setIsOpen(true), [setIsOpen]);

  const branchLeadingSlot = useMemo(
    () => <ThemedGitBranch size={14} uniProps={foregroundMutedIconColorMapping} />,
    [],
  );

  const renderBranchOption = useCallback<NonNullable<ComboboxProps["renderOption"]>>(
    ({ option, selected, active, onPress }) => (
      <ComboboxItem
        label={option.label}
        selected={selected}
        active={active}
        onPress={onPress}
        leadingSlot={branchLeadingSlot}
      />
    ),
    [branchLeadingSlot],
  );

  let emptyText = t("branchSwitcher.empty");
  if (isLoadingBranches) emptyText = t("common.states.loading");
  else if (branchError) emptyText = "";

  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState("");

  const startCreating = useCallback(() => setIsCreating(true), []);

  const submitCreate = useCallback(async () => {
    const name = newName.trim();
    if (!name) return;
    const created = await handleCreateBranch(name);
    if (!created) return;
    setNewName("");
    setIsCreating(false);
    setIsOpen(false);
  }, [newName, handleCreateBranch, setIsOpen]);

  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        {branchError ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {isFetchingBranches ? t("common.states.loading") : t("branchSwitcher.failedToLoad")}
          </Text>
        ) : null}
        {isCreating ? (
          <View style={styles.createRow}>
            <EditingTextInput
              testID="branch-switcher-new-name"
              autoFocus
              initialValue={newName}
              onChangeText={setNewName}
              onSubmitEditing={submitCreate}
              placeholder={t("branchSwitcher.newBranchPlaceholder")}
              style={styles.input}
            />
            <Text style={styles.hint}>
              {t("branchSwitcher.newBranchFrom", { branchName: currentBranchName })}
            </Text>
            <Button
              testID="branch-switcher-create"
              variant="default"
              size="sm"
              onPress={submitCreate}
              disabled={newName.trim().length === 0}
            >
              {t("branchSwitcher.create")}
            </Button>
          </View>
        ) : (
          <Button testID="branch-switcher-new" variant="ghost" size="sm" onPress={startCreating}>
            {`+ ${t("branchSwitcher.newBranch")}`}
          </Button>
        )}
      </View>
    ),
    [
      branchError,
      isFetchingBranches,
      isCreating,
      newName,
      submitCreate,
      startCreating,
      currentBranchName,
      t,
    ],
  );

  if (!currentBranchName) {
    return null;
  }

  return (
    <View ref={anchorRef} collapsable={false} style={styles.anchor}>
      <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
        <TooltipTrigger asChild>
          <ToolbarLabelSelectTrigger
            testID={testID}
            label={currentBranchName}
            open={isOpen}
            disabled={!isConnected}
            onPress={handleOpen}
            accessibilityRole="button"
            accessibilityLabel={t("branchSwitcher.currentBranch", {
              branchName: currentBranchName,
            })}
          />
        </TooltipTrigger>
        <TooltipContent side="bottom">
          <Text style={styles.tooltipText}>{t("branchSwitcher.triggerTooltip")}</Text>
        </TooltipContent>
      </Tooltip>
      <Combobox
        options={branchOptions}
        value={currentBranchName}
        onSelect={handleBranchSelect}
        searchable
        placeholder={t("branchSwitcher.placeholder")}
        searchPlaceholder={t("branchSwitcher.searchPlaceholder")}
        emptyText={emptyText}
        footer={footer}
        title={t("branchSwitcher.title")}
        open={isOpen}
        onOpenChange={setIsOpen}
        anchorRef={anchorRef}
        desktopPlacement={desktopPlacement}
        desktopPreventInitialFlash
        desktopMinWidth={280}
        renderOption={renderBranchOption}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  anchor: {
    flexShrink: 1,
    minWidth: 0,
  },
  footer: { padding: theme.spacing[3], gap: theme.spacing[2] },
  createRow: { gap: theme.spacing[2] },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  action: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  tooltipText: {
    color: theme.colors.popoverForeground,
    fontSize: theme.fontSize.sm,
  },
}));
