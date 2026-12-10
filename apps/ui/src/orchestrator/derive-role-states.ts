import type { AgentLifecycleStatus } from "@getluna/protocol/agent-lifecycle";
import type { OrchestratorRoleRuntimeState } from "./runtime-store";

export interface ObservedAgent {
  id: string;
  parentAgentId: string | null;
  title: string | null;
  status: AgentLifecycleStatus;
  archivedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  lastError?: string | null;
}

export interface DeriveRoleStatesInput {
  orchestratorAgentId: string;
  roles: readonly { id: string; name: string }[];
  agents: readonly ObservedAgent[];
}

interface Match {
  agent: ObservedAgent;
  task: string;
}

/** Workers are tied to a role by title: "<Role name>: <task>". The orchestrator prompt requires it. */
function matchRole(title: string | null, roleName: string): string | null {
  if (!title) return null;
  const separator = title.indexOf(":");
  if (separator < 0) return null;
  const head = title.slice(0, separator).trim().toLowerCase();
  if (head !== roleName.trim().toLowerCase()) return null;
  return title.slice(separator + 1).trim();
}

function toState(match: Match): OrchestratorRoleRuntimeState {
  const { agent, task } = match;
  const startedAt = agent.createdAt.getTime();
  if (agent.status === "running" || agent.status === "initializing") {
    return { status: "working", taskText: task, agentId: agent.id, startedAt };
  }
  if (agent.status === "error") {
    return {
      status: "failed",
      taskText: agent.lastError || task,
      agentId: agent.id,
      startedAt,
      finishedAt: agent.updatedAt.getTime(),
    };
  }
  return {
    status: "done",
    taskText: task,
    agentId: agent.id,
    startedAt,
    finishedAt: agent.updatedAt.getTime(),
  };
}

function pickMatch(matches: readonly Match[]): Match | null {
  const running = matches.filter(
    ({ agent }) => agent.status === "running" || agent.status === "initializing",
  );
  const pool = running.length > 0 ? running : matches;
  return pool.reduce<Match | null>(
    (best, candidate) =>
      !best || candidate.agent.updatedAt.getTime() > best.agent.updatedAt.getTime()
        ? candidate
        : best,
    null,
  );
}

/** What each role is doing, read from the orchestrator's real child agents. */
export function deriveOrchestratorRoleStates(
  input: DeriveRoleStatesInput,
): Record<string, OrchestratorRoleRuntimeState> {
  const children = input.agents.filter(
    (agent) => agent.parentAgentId === input.orchestratorAgentId && !agent.archivedAt,
  );
  const states: Record<string, OrchestratorRoleRuntimeState> = {};
  for (const role of input.roles) {
    const matches: Match[] = [];
    for (const agent of children) {
      const task = matchRole(agent.title, role.name);
      if (task !== null) matches.push({ agent, task });
    }
    const picked = pickMatch(matches);
    states[role.id] = picked
      ? toState(picked)
      : { status: "idle", taskText: "Aguardando tarefa..." };
  }
  return states;
}

export interface ActivityLine {
  id: string;
  text: string;
  at: number;
}

const ACTIVITY_VERB: Record<OrchestratorRoleRuntimeState["status"], string | null> = {
  idle: null,
  working: "trabalhando",
  returning: "devolvendo",
  done: "concluiu",
  failed: "falhou",
};

/** The latest real events per role, newest first. */
export function describeRecentActivity(input: {
  roles: readonly { id: string; name: string }[];
  states: Record<string, OrchestratorRoleRuntimeState>;
  limit: number;
}): ActivityLine[] {
  const lines: ActivityLine[] = [];
  for (const role of input.roles) {
    const state = input.states[role.id];
    const verb = state ? ACTIVITY_VERB[state.status] : null;
    if (!state || !verb) continue;
    const at = state.finishedAt ?? state.startedAt ?? 0;
    lines.push({ id: `${role.id}:${state.status}`, text: `${role.name} ${verb}`, at });
  }
  return lines.toSorted((a, b) => b.at - a.at).slice(0, input.limit);
}
