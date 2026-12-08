import { describe, expect, it } from "vitest";
import { CHAT_INITIAL, chipIntentsFor, reduceChat, type ChatModel } from "./chat-transcript";
import type { OnboardingAgent, OnboardingProject } from "./script";

const CLAUDE: OnboardingAgent = {
  provider: "claude",
  label: "Claude Code",
  installation: { status: "installed", version: "2.1.0" },
};
const PROJECT: OnboardingProject = {
  key: "luna-ade",
  label: "Luna ADE",
  serverId: "local",
  projectId: "project-1",
  repoRoot: "C:/work/luna",
};

function run(actions: Parameters<typeof reduceChat>[1][]): ChatModel {
  return actions.reduce(reduceChat, CHAT_INITIAL);
}

describe("first-use chat transcript", () => {
  it("starts with Luna asking for permission", () => {
    expect(CHAT_INITIAL.turns).toEqual([{ kind: "luna", id: 0, state: { step: "asking" } }]);
  });

  it("adds the user's tap and Luna's next step in order", () => {
    const model = run([{ event: { type: "look" }, userText: "Pode olhar" }]);
    expect(model.turns).toEqual([
      { kind: "luna", id: 0, state: { step: "asking" } },
      { kind: "user", id: 1, text: "Pode olhar" },
      { kind: "luna", id: 2, state: { step: "scanning" } },
    ]);
  });

  it("appends the scan result as Luna's next turn", () => {
    const model = run([
      { event: { type: "look" }, userText: "Pode olhar" },
      { event: { type: "scanned", scan: { status: "ready", agents: [CLAUDE] } } },
    ]);
    expect(model.state).toEqual({ step: "agents", agents: [CLAUDE] });
    expect(model.turns.at(-1)).toEqual({
      kind: "luna",
      id: 3,
      state: { step: "agents", agents: [CLAUDE] },
    });
  });

  it("appends nothing when the event moves no step", () => {
    const model = run([{ event: { type: "pickProject", project: PROJECT }, userText: "x" }]);
    expect(model).toBe(CHAT_INITIAL);
  });

  it("finishes with the chosen project as the last turn", () => {
    const model = run([
      { event: { type: "choose" }, userText: "Prefiro escolher" },
      { event: { type: "pickProject", project: PROJECT }, userText: "Luna ADE" },
    ]);
    expect(model.state).toEqual({
      step: "done",
      target: { kind: "project", project: PROJECT },
    });
    expect(model.turns.slice(-2)).toEqual([
      { kind: "user", id: 3, text: "Luna ADE" },
      { kind: "luna", id: 4, state: model.state },
    ]);
  });
});

describe("chip intents per step", () => {
  it("offers look, choose and skip while asking", () => {
    expect(chipIntentsFor({ step: "asking" }, [])).toEqual([
      { intent: { kind: "look" }, tone: "primary" },
      { intent: { kind: "choose" }, tone: "secondary" },
      { intent: { kind: "skip" }, tone: "ghost" },
    ]);
  });

  it("offers the first project as primary, then folder and skip", () => {
    const chips = chipIntentsFor({ step: "agents", agents: [] }, [PROJECT, PROJECT]);
    expect(chips).toEqual([
      { intent: { kind: "pickProject", project: PROJECT }, tone: "primary" },
      { intent: { kind: "pickProject", project: PROJECT }, tone: "secondary" },
      { intent: { kind: "pickFolder" }, tone: "secondary" },
      { intent: { kind: "skip" }, tone: "ghost" },
    ]);
  });

  it("makes the folder the primary choice when there are no recent projects", () => {
    expect(chipIntentsFor({ step: "manual" }, [])).toEqual([
      { intent: { kind: "pickFolder" }, tone: "primary" },
      { intent: { kind: "skip" }, tone: "ghost" },
    ]);
  });

  it("offers only skip when no agent is installed", () => {
    expect(chipIntentsFor({ step: "noAgents" }, [])).toEqual([
      { intent: { kind: "skip" }, tone: "secondary" },
    ]);
  });

  it("offers start once the chat is done", () => {
    expect(chipIntentsFor({ step: "done", target: { kind: "skip" } }, [])).toEqual([
      { intent: { kind: "start" }, tone: "primary" },
    ]);
  });
});
