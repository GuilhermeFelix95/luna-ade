import {
  useCallback,
  useContext,
  useMemo,
  createContext,
  type ComponentType,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { Globe, SquarePen, SquareTerminal } from "lucide-react-native";
import invariant from "tiny-invariant";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import type { NewTabSelection } from "@/workspace-tabs/new-tab";
import type { WorkspaceTabTarget } from "@/workspace-tabs/model";
import type { TerminalProfile } from "@getluna/protocol/messages";
import { panelCanLaunchInPane, panelSupportsHost, type PaneHost } from "@/panels/panel-manifest";
import {
  getPanelRegistration,
  type PanelIconProps,
  type PanelPresentation,
} from "@/panels/panel-registry";
import {
  getTerminalProfileIcon,
  resolveTerminalProfiles,
} from "@getluna/protocol/terminal-profiles";
import { getBuiltInLaunchOrder, type BuiltInLaunchItemId } from "./internal/catalog";

export type WorkspaceTabLaunchPurpose = "primary" | "supporting";

export type WorkspaceTabLaunchDestination =
  | { kind: "open"; paneId?: string }
  | { kind: "replace"; tabId: string };

export interface NewTabLauncher {
  showChanges: boolean;
  showPullRequest: boolean;
  showBrowser: boolean;
  terminalDisabled: boolean;
  launch: (selection: NewTabSelection, destination: WorkspaceTabLaunchDestination) => void;
  openOrchestrator?: () => void;
}

export interface WorkspaceTabLaunchItem {
  id: string;
  label: string;
  Icon?: ComponentType<PanelIconProps>;
  terminalIconKey?: string;
  shortcutActionId?: string;
  disabled: boolean;
  panelKind: WorkspaceTabTarget["kind"];
  launch: (destination: WorkspaceTabLaunchDestination) => void;
}

export interface WorkspaceTabLaunchGroup {
  id: "tabs" | "plugin-panels" | "terminal-profiles";
  label: string | null;
  items: readonly WorkspaceTabLaunchItem[];
  accessory?: { id: string; label: string; run: () => void };
}

const EMPTY_PANE_PANEL_KINDS: readonly WorkspaceTabTarget["kind"][] = [];

const NewTabLauncherContext = createContext<NewTabLauncher | null>(null);

export function NewTabLauncherProvider({
  value,
  children,
}: {
  value: NewTabLauncher;
  children: ReactNode;
}) {
  return <NewTabLauncherContext.Provider value={value}>{children}</NewTabLauncherContext.Provider>;
}

const BUILT_IN_SELECTIONS = {
  agent: { kind: "agent" },
  terminal: { kind: "terminal" },
  changes: { kind: "target", target: { kind: "changes_tree" } },
  diff: { kind: "target", target: { kind: "working_diff" } },
  files: { kind: "target", target: { kind: "files" } },
  browser: { kind: "browser" },
  pullRequest: { kind: "target", target: { kind: "pull_request" } },
} satisfies Record<BuiltInLaunchItemId, NewTabSelection>;

function getLaunchPresentation(kind: WorkspaceTabTarget["kind"]): PanelPresentation {
  const registration = getPanelRegistration(kind);
  invariant(registration?.presentation, `Panel ${kind} has no launch presentation`);
  return registration.presentation;
}

const PROVIDER_CLI_COMMANDS: Record<string, { command: string; args?: string[]; label?: string }> =
  {
    claude: { command: "claude", label: "Claude Code" },
    codex: { command: "codex", label: "Codex" },
    antigravity: { command: "agy", label: "Antigravity" },
    gemini: { command: "gemini", label: "Gemini CLI" },
    opencode: { command: "opencode", label: "OpenCode" },
    pi: { command: "pi", label: "Pi" },
    copilot: { command: "gh", args: ["copilot"], label: "GitHub Copilot" },
  };

function buildCliProfiles(
  entries: ReturnType<typeof useProvidersSnapshot>["entries"],
  configuredProfiles: readonly TerminalProfile[] | undefined,
): Array<{ profile: TerminalProfile; iconKey?: string }> {
  const cliProfiles: Array<{ profile: TerminalProfile; iconKey?: string }> = [];
  for (const entry of entries ?? []) {
    if (!entry.enabled || entry.status === "unavailable" || entry.status === "error") continue;
    const cliSpec = PROVIDER_CLI_COMMANDS[entry.provider];
    const command = cliSpec?.command ?? entry.provider;
    const name = entry.label?.trim() || cliSpec?.label || entry.provider;
    cliProfiles.push({
      profile: {
        id: `cli:${entry.provider}`,
        name,
        command,
        ...(cliSpec?.args ? { args: cliSpec.args } : {}),
      },
      iconKey: entry.provider,
    });
  }
  if (cliProfiles.length > 0) {
    return cliProfiles;
  }
  return resolveTerminalProfiles(configuredProfiles ? [...configuredProfiles] : undefined).map(
    (profile) => ({
      profile,
      iconKey: getTerminalProfileIcon(profile),
    }),
  );
}

export function useWorkspaceOrchestratorAction(): (() => void) | undefined {
  const launcher = useContext(NewTabLauncherContext);
  return launcher?.openOrchestrator;
}

export function useWorkspaceTabLaunchCatalog(input: {
  serverId: string;
  purpose: WorkspaceTabLaunchPurpose;
  host: PaneHost;
  surface: "menu" | "panel";
  panePanelKinds?: readonly WorkspaceTabTarget["kind"][];
}): readonly WorkspaceTabLaunchGroup[] {
  const { serverId, purpose, host, surface, panePanelKinds = EMPTY_PANE_PANEL_KINDS } = input;
  const { t } = useTranslation();
  const launcher = useContext(NewTabLauncherContext);
  invariant(launcher, "NewTabLauncherProvider is required");
  const { config } = useDaemonConfig(serverId);
  const providersSnapshot = useProvidersSnapshot(serverId, { cwd: null });
  const isCompact = useIsCompactFormFactor();

  const launchSelection = useCallback(
    (selection: NewTabSelection) => (destination: WorkspaceTabLaunchDestination) => {
      launcher.launch(selection, destination);
    },
    [launcher],
  );

  return useMemo(() => {
    const changesPresentation = getLaunchPresentation("changes_tree");
    const diffPresentation = getLaunchPresentation("working_diff");
    const filesPresentation = getLaunchPresentation("files");
    const pullRequestPresentation = getLaunchPresentation("pull_request");
    const builtIns: Record<BuiltInLaunchItemId, WorkspaceTabLaunchItem & { hidden?: boolean }> = {
      agent: {
        id: "agent",
        label: t("workspace.tabs.fallback.agent"),
        Icon: SquarePen,
        shortcutActionId: "workspace-tab-target-agent",
        disabled: false,
        panelKind: "draft",
        launch: launchSelection(BUILT_IN_SELECTIONS.agent),
      },
      terminal: {
        id: "terminal",
        label: t("workspace.tabs.fallback.terminal"),
        Icon: SquareTerminal,
        shortcutActionId: "workspace-terminal-new",
        disabled: launcher.terminalDisabled,
        panelKind: "terminal",
        launch: launchSelection(BUILT_IN_SELECTIONS.terminal),
      },
      changes: {
        id: "changes",
        label: changesPresentation.label(t),
        Icon: changesPresentation.icon,
        disabled: false,
        panelKind: "changes_tree",
        hidden: !launcher.showChanges,
        launch: launchSelection(BUILT_IN_SELECTIONS.changes),
      },
      diff: {
        id: "diff",
        label: diffPresentation.label(t),
        Icon: diffPresentation.icon,
        shortcutActionId: "workspace-tab-target-changes",
        disabled: false,
        panelKind: "working_diff",
        // Compact Changes shows each file's diff inline, so a separate Diff panel is redundant.
        hidden: !launcher.showChanges || isCompact,
        launch: launchSelection(BUILT_IN_SELECTIONS.diff),
      },
      files: {
        id: "files",
        label: filesPresentation.label(t),
        Icon: filesPresentation.icon,
        shortcutActionId: "workspace-tab-target-files",
        disabled: false,
        panelKind: "files",
        launch: launchSelection(BUILT_IN_SELECTIONS.files),
      },
      browser: {
        id: "browser",
        label: t("workspace.tabs.fallback.browser"),
        Icon: Globe,
        shortcutActionId: "workspace-tab-target-browser",
        disabled: false,
        panelKind: "browser",
        hidden: !launcher.showBrowser,
        launch: launchSelection(BUILT_IN_SELECTIONS.browser),
      },
      pullRequest: {
        id: "pull-request",
        label: pullRequestPresentation.label(t),
        Icon: pullRequestPresentation.icon,
        disabled: false,
        panelKind: "pull_request",
        hidden: !launcher.showPullRequest,
        launch: launchSelection(BUILT_IN_SELECTIONS.pullRequest),
      },
    };
    const tabItems = getBuiltInLaunchOrder(purpose).flatMap((id) => {
      const item = builtIns[id];
      return item.hidden || !panelSupportsHost(item.panelKind, host) ? [] : [item];
    });

    const cliProfiles = buildCliProfiles(providersSnapshot.entries, config?.terminalProfiles);

    const groups: WorkspaceTabLaunchGroup[] = [{ id: "tabs", label: null, items: tabItems }];
    if (cliProfiles.length > 0) {
      groups.push({
        id: "terminal-profiles",
        label: t("workspace.tabs.actions.terminalProfilesMenu"),
        items: cliProfiles.map(({ profile, iconKey }) => ({
          id: `terminal-profile:${profile.id}`,
          label: profile.name,
          terminalIconKey: iconKey,
          disabled: launcher.terminalDisabled,
          panelKind: "terminal",
          launch: launchSelection({ kind: "terminal", profile }),
        })),
      });
    }
    if (surface !== "menu") return groups;
    return groups.flatMap((group) => {
      const items = group.items.filter((item) =>
        panelCanLaunchInPane(item.panelKind, panePanelKinds),
      );
      return items.length > 0 ? [{ ...group, items }] : [];
    });
  }, [
    config?.terminalProfiles,
    providersSnapshot.entries,
    isCompact,
    launchSelection,
    launcher,
    purpose,
    host,
    surface,
    panePanelKinds,
    t,
  ]);
}

export { getBuiltInLaunchOrder } from "./internal/catalog";
