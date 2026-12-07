import { router } from "expo-router";
import { useEffect } from "react";
import {
  openOrFocusMuseInWorkspaceBrowser,
  openUrlInWorkspaceBrowser,
} from "@/desktop/browser/open-url-in-workspace";
import { getDesktopHost } from "@/desktop/host";
import { useHosts } from "@/runtime/host-runtime";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import {
  buildHostWorkspaceRoute,
  buildSchedulesRoute,
  buildSettingsHostSectionRoute,
  normalizeHostSectionSlug,
} from "@/utils/host-routes";

type MuseConnectorUiCommand =
  | { action: "open_browser"; url: string; workspaceId?: string }
  | { action: "open_settings"; section?: string }
  | { action: "switch_workspace"; workspaceId: string }
  | { action: "open_schedules" }
  | { action: "open_muse"; workspaceId?: string }
  | { action: "focus_window" };

function isMuseUiCommand(value: unknown): value is MuseConnectorUiCommand {
  return (
    typeof value === "object" &&
    value !== null &&
    "action" in value &&
    typeof (value as { action?: unknown }).action === "string"
  );
}

/** Listens for UI control commands sent from the Muse Personal Connector via Electron IPC. */
export function MuseConnectorUiSync() {
  const activeWorkspace = useActiveWorkspaceSelection();
  const hosts = useHosts();
  const serverId = activeWorkspace?.serverId ?? hosts[0]?.serverId ?? "local";
  const activeWorkspaceId = activeWorkspace?.workspaceId ?? null;

  useEffect(() => {
    const subscribe = getDesktopHost()?.events?.on;
    if (typeof subscribe !== "function") return;

    const unsubscribe = subscribe("muse-connector-ui", (payload) => {
      if (!isMuseUiCommand(payload)) return;

      if (payload.action === "open_browser") {
        const targetWorkspaceId = payload.workspaceId ?? activeWorkspaceId;
        if (targetWorkspaceId) {
          openUrlInWorkspaceBrowser({
            serverId,
            workspaceId: targetWorkspaceId,
            url: payload.url,
          });
        }
        return;
      }

      if (payload.action === "open_muse") {
        const targetWorkspaceId = payload.workspaceId ?? activeWorkspaceId;
        if (targetWorkspaceId) {
          openOrFocusMuseInWorkspaceBrowser({ serverId, workspaceId: targetWorkspaceId });
        }
        return;
      }

      if (payload.action === "open_settings") {
        const section = normalizeHostSectionSlug(payload.section ?? "providers");
        if (section) router.push(buildSettingsHostSectionRoute(serverId, section));
        return;
      }

      if (payload.action === "switch_workspace") {
        router.push(buildHostWorkspaceRoute(serverId, payload.workspaceId));
        return;
      }

      if (payload.action === "open_schedules") {
        router.push(buildSchedulesRoute());
      }
    });

    if (typeof unsubscribe === "function") {
      return unsubscribe;
    }
    return () => {
      void unsubscribe?.then((dispose) => {
        dispose();
        return undefined;
      });
    };
  }, [activeWorkspaceId, serverId]);

  return null;
}
