import { create } from "zustand";
import {
  getActiveOrchestratorRoles,
  getRoleMetaById,
  type OrchestratorConfig,
  type OrchestratorRoleMeta,
} from "./model";
import { saveOrchestratorSessionConfig } from "./storage";

export type OrchestratorHandoffDirection = "send" | "return";

export interface OrchestratorRoleRuntimeState {
  status: "idle" | "working" | "returning" | "done" | "failed";
  taskText: string;
  agentId?: string;
  startedAt?: number;
  finishedAt?: number;
  /** The CLI and model the worker really runs on, e.g. "opencode · mimo-v2.6-flash-free". */
  cli?: string;
}

export interface OrchestratorHandoffLog {
  id: string;
  text: string;
  timestamp: number;
}

export interface OrchestratorSessionState {
  agentId: string;
  config: OrchestratorConfig;
  customRoles: OrchestratorRoleMeta[];
  status: "running" | "paused" | "completed";
  activeRoleId: string | null;
  direction: OrchestratorHandoffDirection;
  hubMessage: string;
  handoffLogs: OrchestratorHandoffLog[];
  roleStates: Record<string, OrchestratorRoleRuntimeState>;
}

interface OrchestratorRuntimeStore {
  sidebarSelectedByWorkspace: Record<string, boolean>;
  sessionsByWorkspace: Record<string, OrchestratorSessionState>;
  modalRequestByWorkspace: Record<string, "create" | "edit" | null>;
  editingAgentIdByWorkspace: Record<string, string | null>;
  selectInSidebar: (workspaceKey: string, selected: boolean) => void;
  requestModal: (workspaceKey: string, mode: "create" | "edit" | null, agentId?: string) => void;
  startSession: (
    workspaceKey: string,
    input: {
      agentId: string;
      config: OrchestratorConfig;
      customRoles: OrchestratorRoleMeta[];
      initialPrompt?: string;
      silent?: boolean;
    },
  ) => void;
  updateSessionConfig: (
    workspaceKey: string,
    input: { config: OrchestratorConfig; customRoles: OrchestratorRoleMeta[] },
  ) => void;
  setPaused: (workspaceKey: string, paused: boolean) => void;
  recordHandoff: (
    workspaceKey: string,
    input: {
      roleId: string;
      direction: OrchestratorHandoffDirection;
      message: string;
      taskText: string;
      subagentId?: string;
    },
  ) => void;
  completeSession: (workspaceKey: string) => void;
}

function buildInitialRoleStates(
  config: OrchestratorConfig,
  customRoles: readonly OrchestratorRoleMeta[],
  firstRoleId: string | null,
): Record<string, OrchestratorRoleRuntimeState> {
  const states: Record<string, OrchestratorRoleRuntimeState> = {};
  for (const role of getActiveOrchestratorRoles(config, customRoles)) {
    const isFirst = role.id === firstRoleId;
    states[role.id] = {
      status: isFirst ? "working" : "idle",
      taskText: isFirst ? "Recebendo objetivo inicial..." : "Aguardando tarefa...",
    };
  }
  return states;
}

export const useOrchestratorRuntimeStore = create<OrchestratorRuntimeStore>((set) => ({
  sidebarSelectedByWorkspace: {},
  sessionsByWorkspace: {},
  modalRequestByWorkspace: {},
  editingAgentIdByWorkspace: {},

  selectInSidebar: (workspaceKey, selected) =>
    set((state) => ({
      sidebarSelectedByWorkspace: {
        ...state.sidebarSelectedByWorkspace,
        [workspaceKey]: selected,
      },
    })),

  requestModal: (workspaceKey, mode, agentId) =>
    set((state) => ({
      modalRequestByWorkspace: {
        ...state.modalRequestByWorkspace,
        [workspaceKey]: mode,
      },
      editingAgentIdByWorkspace: {
        ...state.editingAgentIdByWorkspace,
        [workspaceKey]: mode === "edit" ? (agentId ?? null) : null,
      },
    })),

  startSession: (workspaceKey, input) => {
    void saveOrchestratorSessionConfig(workspaceKey, {
      agentId: input.agentId,
      config: input.config,
      customRoles: input.customRoles,
    });
    set((state) => {
      const activeRoles = getActiveOrchestratorRoles(input.config, input.customRoles);
      const firstRole = activeRoles[0] ?? null;
      const firstRoleName = firstRole
        ? (getRoleMetaById(firstRole.id, input.customRoles)?.name ?? firstRole.id)
        : null;
      const hubMessage = firstRoleName
        ? `Enviando contexto isolado → ${firstRoleName}`
        : "Executando diretamente no Orquestrador";

      return {
        sidebarSelectedByWorkspace: input.silent
          ? state.sidebarSelectedByWorkspace
          : {
              ...state.sidebarSelectedByWorkspace,
              [workspaceKey]: true,
            },
        sessionsByWorkspace: {
          ...state.sessionsByWorkspace,
          [workspaceKey]: {
            agentId: input.agentId,
            config: input.config,
            customRoles: input.customRoles,
            status: "running",
            activeRoleId: firstRole?.id ?? null,
            direction: "send",
            hubMessage,
            handoffLogs: firstRoleName
              ? [
                  {
                    id: `log_${Date.now()}`,
                    text: `Orquestrador ➔ ${firstRoleName}`,
                    timestamp: Date.now(),
                  },
                ]
              : [],
            roleStates: buildInitialRoleStates(
              input.config,
              input.customRoles,
              firstRole?.id ?? null,
            ),
          },
        },
      };
    });
  },

  updateSessionConfig: (workspaceKey, input) =>
    set((state) => {
      const existing = state.sessionsByWorkspace[workspaceKey];
      if (!existing) return state;
      void saveOrchestratorSessionConfig(workspaceKey, {
        agentId: existing.agentId,
        config: input.config,
        customRoles: input.customRoles,
      });
      const nextRoleStates: Record<string, OrchestratorRoleRuntimeState> = {};
      for (const role of getActiveOrchestratorRoles(input.config, input.customRoles)) {
        nextRoleStates[role.id] = existing.roleStates[role.id] ?? {
          status: "idle",
          taskText: "Aguardando tarefa...",
        };
      }
      return {
        sessionsByWorkspace: {
          ...state.sessionsByWorkspace,
          [workspaceKey]: {
            ...existing,
            config: input.config,
            customRoles: input.customRoles,
            roleStates: nextRoleStates,
            handoffLogs: [
              {
                id: `log_${Date.now()}`,
                text: "Configuração do Orquestrador atualizada",
                timestamp: Date.now(),
              },
              ...existing.handoffLogs.slice(0, 9),
            ],
          },
        },
      };
    }),

  setPaused: (workspaceKey, paused) =>
    set((state) => {
      const existing = state.sessionsByWorkspace[workspaceKey];
      if (!existing) return state;
      return {
        sessionsByWorkspace: {
          ...state.sessionsByWorkspace,
          [workspaceKey]: {
            ...existing,
            status: paused ? "paused" : "running",
          },
        },
      };
    }),

  recordHandoff: (workspaceKey, input) =>
    set((state) => {
      const existing = state.sessionsByWorkspace[workspaceKey];
      if (!existing) return state;
      const roleName = getRoleMetaById(input.roleId, existing.customRoles)?.name ?? input.roleId;
      const prevRoleState = existing.roleStates[input.roleId];
      const nextRoleStates: Record<string, OrchestratorRoleRuntimeState> = {
        ...existing.roleStates,
        [input.roleId]: {
          status: input.direction === "send" ? "working" : "returning",
          taskText: input.taskText,
          agentId: input.subagentId ?? prevRoleState?.agentId,
        },
      };
      if (existing.activeRoleId && existing.activeRoleId !== input.roleId) {
        const prevActive = nextRoleStates[existing.activeRoleId];
        if (prevActive && prevActive.status !== "done") {
          nextRoleStates[existing.activeRoleId] = {
            ...prevActive,
            status: "done",
            taskText: "Entrega devolvida ao Orquestrador",
          };
        }
      }
      const logLine =
        input.direction === "send" ? `Orquestrador ➔ ${roleName}` : `${roleName} ➔ Orquestrador`;
      return {
        sessionsByWorkspace: {
          ...state.sessionsByWorkspace,
          [workspaceKey]: {
            ...existing,
            status: "running",
            activeRoleId: input.roleId,
            direction: input.direction,
            hubMessage: input.message,
            roleStates: nextRoleStates,
            handoffLogs: [
              { id: `log_${Date.now()}`, text: logLine, timestamp: Date.now() },
              ...existing.handoffLogs.slice(0, 9),
            ],
          },
        },
      };
    }),

  completeSession: (workspaceKey) =>
    set((state) => {
      const existing = state.sessionsByWorkspace[workspaceKey];
      if (!existing) return state;
      const nextRoleStates: Record<string, OrchestratorRoleRuntimeState> = {};
      for (const [id, roleState] of Object.entries(existing.roleStates)) {
        nextRoleStates[id] = {
          ...roleState,
          status: "done",
        };
      }
      return {
        sessionsByWorkspace: {
          ...state.sessionsByWorkspace,
          [workspaceKey]: {
            ...existing,
            status: "completed",
            activeRoleId: null,
            direction: "return",
            hubMessage: "Orquestração concluída e consolidada.",
            roleStates: nextRoleStates,
          },
        },
      };
    }),
}));
