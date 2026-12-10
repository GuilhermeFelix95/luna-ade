import { describe, expect, it } from "vitest";
import {
  deriveOrchestratorRoleStates,
  describeRecentActivity,
  type ObservedAgent,
} from "./derive-role-states";

const ROLES = [
  { id: "executor", name: "Executor" },
  { id: "tester", name: "Testador" },
  { id: "reviewer", name: "Revisor" },
];

function agent(overrides: Partial<ObservedAgent> & { id: string }): ObservedAgent {
  return {
    parentAgentId: "boss",
    title: null,
    status: "running",
    archivedAt: null,
    createdAt: new Date(1000),
    updatedAt: new Date(2000),
    lastError: null,
    ...overrides,
  };
}

describe("deriveOrchestratorRoleStates", () => {
  it("starts every role idle when the orchestrator has no workers", () => {
    const states = deriveOrchestratorRoleStates({
      orchestratorAgentId: "boss",
      roles: ROLES,
      agents: [],
    });
    expect(states.executor).toMatchObject({ status: "idle" });
    expect(states.tester).toMatchObject({ status: "idle" });
  });

  it("maps a running child titled with the role name to a working role", () => {
    const states = deriveOrchestratorRoleStates({
      orchestratorAgentId: "boss",
      roles: ROLES,
      agents: [agent({ id: "w1", title: "Executor: trocar a lista de provedores" })],
    });
    expect(states.executor).toEqual({
      status: "working",
      taskText: "trocar a lista de provedores",
      agentId: "w1",
      startedAt: 1000,
    });
  });

  it("maps finished and failed children", () => {
    const states = deriveOrchestratorRoleStates({
      orchestratorAgentId: "boss",
      roles: ROLES,
      agents: [
        agent({
          id: "w1",
          title: "Testador: rodar testes",
          status: "idle",
          updatedAt: new Date(5000),
        }),
        agent({ id: "w2", title: "Revisor: revisar diff", status: "error", lastError: "boom" }),
      ],
    });
    expect(states.tester).toMatchObject({ status: "done", finishedAt: 5000 });
    expect(states.reviewer).toMatchObject({ status: "failed", taskText: "boom" });
  });

  it("ignores other orchestrators' children, archived workers and untitled agents", () => {
    const states = deriveOrchestratorRoleStates({
      orchestratorAgentId: "boss",
      roles: ROLES,
      agents: [
        agent({ id: "x1", parentAgentId: "someone-else", title: "Executor: outro" }),
        agent({ id: "x2", title: "Executor: arquivado", archivedAt: new Date(3000) }),
        agent({ id: "x3", title: "Sem papel conhecido" }),
        agent({ id: "x4", title: null }),
      ],
    });
    expect(states.executor).toMatchObject({ status: "idle" });
  });

  it("prefers the running worker when a role has several", () => {
    const states = deriveOrchestratorRoleStates({
      orchestratorAgentId: "boss",
      roles: ROLES,
      agents: [
        agent({ id: "old", title: "Executor: etapa 1", status: "idle", updatedAt: new Date(9000) }),
        agent({ id: "new", title: "Executor: etapa 2", status: "running" }),
      ],
    });
    expect(states.executor).toMatchObject({ status: "working", agentId: "new" });
  });

  it("matches the role name case-insensitively", () => {
    const states = deriveOrchestratorRoleStates({
      orchestratorAgentId: "boss",
      roles: ROLES,
      agents: [agent({ id: "w1", title: "executor : etapa" })],
    });
    expect(states.executor).toMatchObject({ status: "working", agentId: "w1" });
  });
});

describe("describeRecentActivity", () => {
  it("lists real events newest first and skips idle roles", () => {
    const lines = describeRecentActivity({
      roles: ROLES,
      limit: 5,
      states: {
        executor: { status: "working", taskText: "x", startedAt: 2000 },
        tester: { status: "done", taskText: "y", startedAt: 1000, finishedAt: 4000 },
        reviewer: { status: "idle", taskText: "" },
      },
    });
    expect(lines.map((line) => line.text)).toEqual(["Testador concluiu", "Executor trabalhando"]);
  });

  it("respects the limit", () => {
    const lines = describeRecentActivity({
      roles: ROLES,
      limit: 1,
      states: {
        executor: { status: "working", taskText: "x", startedAt: 2000 },
        tester: { status: "done", taskText: "y", startedAt: 1000, finishedAt: 4000 },
      },
    });
    expect(lines).toHaveLength(1);
  });
});
