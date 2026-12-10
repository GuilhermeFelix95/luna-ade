import {
  BUILTIN_TOOL_GROUPS,
  type BuiltInToolGroup,
  type DaemonPermission,
} from "@getluna/protocol/messages";
import type { LunaToolGroup, LunaToolScope } from "./types.js";

export interface LunaToolMetadata {
  readonly group: LunaToolGroup;
  readonly scope: LunaToolScope;
  readonly permission: DaemonPermission;
}

const BUILTIN_TOOL_GROUP_SET: ReadonlySet<string> = new Set(BUILTIN_TOOL_GROUPS);

export function isBuiltInToolGroup(group: LunaToolGroup): group is BuiltInToolGroup {
  return BUILTIN_TOOL_GROUP_SET.has(group);
}

export function isToolAllowedInScope(
  toolScope: LunaToolScope,
  catalogScope: "agent" | "top-level",
): boolean {
  return toolScope === "both" || toolScope === catalogScope;
}

export const BUILTIN_TOOL_METADATA = {
  // Voice (internal session-attached)
  speak: { group: "voice", scope: "agent", permission: "workspace.write" },

  // Browser automation (opt-in group, bound to agent workspace)
  browser_list_hosts: { group: "browser", scope: "agent", permission: "workspace.read" },
  browser_list_tabs: { group: "browser", scope: "agent", permission: "workspace.read" },
  browser_new_tab: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_snapshot: { group: "browser", scope: "agent", permission: "workspace.read" },
  browser_click: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_fill: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_wait: { group: "browser", scope: "agent", permission: "workspace.read" },
  browser_type: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_keypress: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_navigate: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_back: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_forward: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_reload: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_screenshot: { group: "browser", scope: "agent", permission: "workspace.read" },
  browser_pdf: { group: "browser", scope: "agent", permission: "workspace.read" },
  browser_upload: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_hover: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_select: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_check: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_focus: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_drag: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_logs: { group: "browser", scope: "agent", permission: "workspace.read" },
  browser_cookies: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_evaluate: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_scroll: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_resize: { group: "browser", scope: "agent", permission: "workspace.write" },
  browser_close_tab: { group: "browser", scope: "agent", permission: "workspace.write" },

  // Orchestration (hosts, workspaces, agents, prompts, permissions, providers, scripts, terminals)
  list_hosts: { group: "orchestration", scope: "both", permission: "daemon.read" },
  create_workspace: { group: "orchestration", scope: "both", permission: "workspace.manage" },
  list_workspaces: { group: "orchestration", scope: "both", permission: "workspace.read" },
  archive_workspace: { group: "orchestration", scope: "both", permission: "workspace.manage" },
  rename_workspace: { group: "orchestration", scope: "both", permission: "workspace.manage" },
  update_workspace: { group: "orchestration", scope: "both", permission: "workspace.manage" },
  create_agent: { group: "orchestration", scope: "both", permission: "workspace.write" },
  send_agent_prompt: { group: "orchestration", scope: "both", permission: "workspace.write" },
  get_agent_status: { group: "orchestration", scope: "both", permission: "workspace.read" },
  get_agent_activity: { group: "orchestration", scope: "both", permission: "workspace.read" },
  get_orchestration_metrics: {
    group: "orchestration",
    scope: "both",
    permission: "workspace.read",
  },
  list_agents: { group: "orchestration", scope: "both", permission: "workspace.read" },
  cancel_agent: { group: "orchestration", scope: "both", permission: "workspace.write" },
  archive_agent: { group: "orchestration", scope: "both", permission: "workspace.write" },
  kill_agent: { group: "orchestration", scope: "both", permission: "workspace.write" },
  update_agent: { group: "orchestration", scope: "both", permission: "workspace.write" },
  set_agent_mode: { group: "orchestration", scope: "both", permission: "workspace.write" },
  list_pending_permissions: { group: "orchestration", scope: "both", permission: "workspace.read" },
  respond_to_permission: { group: "orchestration", scope: "both", permission: "workspace.write" },
  list_providers: { group: "orchestration", scope: "both", permission: "daemon.read" },
  list_models: { group: "orchestration", scope: "both", permission: "daemon.read" },
  list_profiles: { group: "orchestration", scope: "both", permission: "daemon.read" },
  inspect_provider: { group: "orchestration", scope: "both", permission: "daemon.read" },
  list_terminals: { group: "orchestration", scope: "both", permission: "workspace.read" },
  create_terminal: { group: "orchestration", scope: "both", permission: "workspace.write" },
  kill_terminal: { group: "orchestration", scope: "both", permission: "workspace.write" },
  capture_terminal: { group: "orchestration", scope: "both", permission: "workspace.read" },
  send_terminal_keys: { group: "orchestration", scope: "both", permission: "workspace.write" },

  // Schedules & agent-scoped heartbeats
  create_schedule: { group: "schedules", scope: "both", permission: "automation.manage" },
  create_heartbeat: { group: "schedules", scope: "agent", permission: "automation.manage" },
  delete_heartbeat: { group: "schedules", scope: "agent", permission: "automation.manage" },
  list_schedules: { group: "schedules", scope: "both", permission: "automation.manage" },
  inspect_schedule: { group: "schedules", scope: "both", permission: "automation.manage" },
  pause_schedule: { group: "schedules", scope: "both", permission: "automation.manage" },
  resume_schedule: { group: "schedules", scope: "both", permission: "automation.manage" },
  delete_schedule: { group: "schedules", scope: "both", permission: "automation.manage" },
  update_schedule: { group: "schedules", scope: "both", permission: "automation.manage" },
  schedule_logs: { group: "schedules", scope: "both", permission: "automation.manage" },
  run_schedule_once: { group: "schedules", scope: "both", permission: "automation.manage" },

  // Change request watching (PR/MR subscriptions)
  subscribe_change_request: {
    group: "changeRequests",
    scope: "agent",
    permission: "workspace.read",
  },
  unsubscribe_change_request: {
    group: "changeRequests",
    scope: "agent",
    permission: "workspace.read",
  },
} as const satisfies Record<string, LunaToolMetadata>;

export type BuiltInToolName = keyof typeof BUILTIN_TOOL_METADATA;
