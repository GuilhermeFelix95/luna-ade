interface AgentLike {
  cwd: string;
  status: string;
  pendingPermissions: readonly unknown[];
}

// An agent is "active" in a workspace while it runs a turn or waits for a permission answer.
export function hasActiveAgentsInCwd(agents: Iterable<AgentLike>, cwd: string): boolean {
  for (const agent of agents) {
    if (agent.cwd !== cwd) continue;
    if (agent.status === "running" || agent.pendingPermissions.length > 0) return true;
  }
  return false;
}
