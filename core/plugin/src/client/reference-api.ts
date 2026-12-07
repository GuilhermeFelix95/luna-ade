import type {
  LunaApi,
  LunaAgent,
  LunaAgentHandle,
  LunaWorkspace,
  LunaWorkspaceHandle,
  LunaWorkspaceCreateOptions,
} from "@getluna/client";
import type { LunaTerminal, LunaTerminalHandle } from "@getluna/client";
import type { PluginProjectSnapshot } from "../contracts.js";
import type { AgentRef, ProjectRef, TerminalRef, WorkspaceRef } from "../refs.js";
import type { PluginSidebarViewProps } from "./contracts.js";

export interface PluginProjectHandle {
  readonly ref: ProjectRef;
  open(): void;
  createWorkspace(
    input?: Omit<LunaWorkspaceCreateOptions, "source"> & {
      source?: LunaWorkspaceCreateOptions["source"];
    },
  ): Promise<LunaWorkspaceHandle>;
}
export interface PluginTerminalHandle extends LunaTerminalHandle {
  focus(): void;
}
export interface PluginLunaApi extends LunaApi {
  workspaces: Omit<LunaApi["workspaces"], "ref"> & {
    ref(workspace: string | LunaWorkspace | WorkspaceRef): LunaWorkspaceHandle;
  };
  agents: Omit<LunaApi["agents"], "ref"> & {
    ref(agent: string | LunaAgent | AgentRef): LunaAgentHandle;
  };
  projects: LunaApi["projects"] & { ref(project: ProjectRef): PluginProjectHandle };
  terminals: Omit<LunaApi["terminals"], "ref"> & {
    ref(terminal: TerminalRef): PluginTerminalHandle;
    ref(terminal: string | LunaTerminal): LunaTerminalHandle;
  };
}

/** Host adapter; the installation retains its single API identity across every surface. */
export function createPluginReferenceApi(input: {
  luna: LunaApi;
  resolveHost(hostId: string): LunaApi;
  readProject(ref: ProjectRef): PluginProjectSnapshot | null;
  navigation: PluginSidebarViewProps["navigation"];
}): PluginLunaApi {
  const { luna } = input;
  const workspaceRef = luna.workspaces.ref;
  const agentRef = luna.agents.ref;
  const terminalRef = luna.terminals.ref;
  function refWorkspace(workspace: string | LunaWorkspace | WorkspaceRef) {
    if (typeof workspace !== "string" && "hostId" in workspace)
      return input.resolveHost(workspace.hostId).workspaces.ref(workspace.id);
    return workspaceRef(workspace);
  }
  function refAgent(agent: string | LunaAgent | AgentRef) {
    if (typeof agent !== "string" && "hostId" in agent)
      return input.resolveHost(agent.hostId).agents.ref(agent.id);
    return agentRef(agent);
  }
  function terminal(ref: TerminalRef): PluginTerminalHandle;
  function terminal(ref: string | LunaTerminal): LunaTerminalHandle;
  function terminal(ref: TerminalRef | string | LunaTerminal): LunaTerminalHandle {
    if (typeof ref !== "string" && "hostId" in ref) {
      const handle = input.resolveHost(ref.hostId).terminals.ref(ref.id);
      return Object.assign(handle, { focus: () => input.navigation.openTerminal(ref) });
    }
    return terminalRef(ref);
  }
  function project(ref: ProjectRef): PluginProjectHandle {
    return {
      ref,
      open: () => input.navigation.openProject(ref),
      async createWorkspace(options = {}) {
        const snapshot = input.readProject(ref);
        if (!snapshot) throw new Error("Project is no longer available");
        const source = options.source ?? { kind: "directory", path: snapshot.rootPath };
        return input.resolveHost(ref.hostId).workspaces.create({ ...options, source });
      },
    };
  }
  return Object.assign(luna, {
    workspaces: Object.assign(luna.workspaces, { ref: refWorkspace }),
    agents: Object.assign(luna.agents, { ref: refAgent }),
    projects: Object.assign(luna.projects, { ref: project }),
    terminals: Object.assign(luna.terminals, { ref: terminal }),
  });
}
