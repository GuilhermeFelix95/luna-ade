import { useMemo } from "react";
import { useSessionStore } from "@/stores/session-store";
import { deriveOrchestratorRoleStates } from "./derive-role-states";
import { getActiveOrchestratorRoles, getRoleMetaById, type OrchestratorRoleConfig } from "./model";
import type { OrchestratorRoleRuntimeState, OrchestratorSessionState } from "./runtime-store";

export interface OrchestratorLive {
  activeRoles: OrchestratorRoleConfig[];
  roleNames: { id: string; name: string }[];
  roleStates: Record<string, OrchestratorRoleRuntimeState>;
}

const EMPTY: OrchestratorLive = { activeRoles: [], roleNames: [], roleStates: {} };

/** The active roles of an orchestration and what each is doing, from the real child agents. */
export function useOrchestratorLive(
  serverId: string,
  session: OrchestratorSessionState | null,
): OrchestratorLive {
  const agents = useSessionStore((s) => s.sessions[serverId]?.agents);
  return useMemo(() => {
    if (!session) return EMPTY;
    const activeRoles = getActiveOrchestratorRoles(session.config, session.customRoles);
    const roleNames = activeRoles.map((role) => ({
      id: role.id,
      name: getRoleMetaById(role.id, session.customRoles)?.name ?? role.id,
    }));
    const roleStates = agents
      ? deriveOrchestratorRoleStates({
          orchestratorAgentId: session.agentId,
          roles: roleNames,
          agents: [...agents.values()],
        })
      : {};
    return { activeRoles, roleNames, roleStates };
  }, [agents, session]);
}
