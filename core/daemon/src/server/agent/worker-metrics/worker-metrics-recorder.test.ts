import { describe, expect, test } from "vitest";
import { PARENT_AGENT_ID_LABEL } from "@getluna/protocol/agent-labels";
import type { AgentManagerEvent } from "../agent-manager.js";
import { WorkerMetricsRecorder } from "./worker-metrics-recorder.js";

function clock() {
  let at = 0;
  return {
    now: () => at,
    set: (value: number) => {
      at = value;
    },
  };
}

function state(id: string, parent: string | null, model = "m1"): AgentManagerEvent {
  return {
    type: "agent_state",
    agent: {
      id,
      provider: "codex",
      labels: parent ? { [PARENT_AGENT_ID_LABEL]: parent } : {},
      config: { model },
    },
  } as unknown as AgentManagerEvent;
}

function stream(agentId: string, event: Record<string, unknown>): AgentManagerEvent {
  return {
    type: "agent_stream",
    agentId,
    event: { provider: "codex", ...event },
  } as unknown as AgentManagerEvent;
}

describe("WorkerMetricsRecorder", () => {
  test("measures a worker's turn with the clock and keeps the usage the provider reported", () => {
    const time = clock();
    const recorder = new WorkerMetricsRecorder({ now: time.now });
    recorder.observe(state("w1", "boss"));
    time.set(1000);
    recorder.observe(stream("w1", { type: "turn_started", turnId: "t1" }));
    time.set(4000);
    recorder.observe(
      stream("w1", {
        type: "turn_completed",
        turnId: "t1",
        usage: { inputTokens: 120, outputTokens: 30 },
      }),
    );

    expect(recorder.forAgent("w1")).toMatchObject({
      agentId: "w1",
      parentAgentId: "boss",
      provider: "codex",
      model: "m1",
      totalDurationMs: 3000,
      turns: [
        {
          turnId: "t1",
          outcome: "completed",
          durationMs: 3000,
          usage: { inputTokens: 120, outputTokens: 30 },
        },
      ],
    });
  });

  test("ignores agents that have no parent", () => {
    const recorder = new WorkerMetricsRecorder({ now: () => 0 });
    recorder.observe(state("solo", null));
    recorder.observe(stream("solo", { type: "turn_started", turnId: "t1" }));
    expect(recorder.forAgent("solo")).toBeNull();
  });

  test("summarizes a parent's workers: parallel work shows up as time saved", () => {
    const time = clock();
    const recorder = new WorkerMetricsRecorder({ now: time.now });
    recorder.observe(state("a", "boss"));
    recorder.observe(state("b", "boss"));
    recorder.observe(state("other", "someone-else"));
    time.set(0);
    recorder.observe(stream("a", { type: "turn_started", turnId: "ta" }));
    time.set(1000);
    recorder.observe(stream("b", { type: "turn_started", turnId: "tb" }));
    time.set(3000);
    recorder.observe(stream("b", { type: "turn_completed", turnId: "tb" }));
    time.set(4000);
    recorder.observe(stream("a", { type: "turn_completed", turnId: "ta" }));

    const summary = recorder.forParent("boss");
    expect(summary.workers.map((worker) => worker.agentId).sort()).toEqual(["a", "b"]);
    expect(summary).toMatchObject({
      parentAgentId: "boss",
      workerTimeMs: 6000,
      wallClockMs: 4000,
      running: 0,
    });
  });

  test("counts retries, failures and cancellations as separate turns", () => {
    const time = clock();
    const recorder = new WorkerMetricsRecorder({ now: time.now });
    recorder.observe(state("w", "boss"));
    time.set(0);
    recorder.observe(stream("w", { type: "turn_started", turnId: "t1" }));
    time.set(500);
    recorder.observe(stream("w", { type: "turn_failed", turnId: "t1", error: "boom" }));
    recorder.observe(stream("w", { type: "turn_started", turnId: "t2" }));
    time.set(900);
    recorder.observe(stream("w", { type: "turn_canceled", turnId: "t2", reason: "user" }));

    expect(recorder.forAgent("w")?.turns.map((turn) => turn.outcome)).toEqual([
      "failed",
      "canceled",
    ]);
  });

  test("a turn still running counts as running and adds no duration yet", () => {
    const time = clock();
    const recorder = new WorkerMetricsRecorder({ now: time.now });
    recorder.observe(state("w", "boss"));
    time.set(100);
    recorder.observe(stream("w", { type: "turn_started", turnId: "t1" }));
    time.set(900);

    expect(recorder.forAgent("w")).toMatchObject({ totalDurationMs: 0 });
    expect(recorder.forParent("boss")).toMatchObject({ running: 1, workerTimeMs: 0 });
  });

  test("keeps memory bounded by dropping the oldest finished workers", () => {
    const time = clock();
    const recorder = new WorkerMetricsRecorder({ now: time.now, maxWorkers: 2 });
    for (const id of ["w1", "w2", "w3"]) {
      recorder.observe(state(id, "boss"));
      recorder.observe(stream(id, { type: "turn_started", turnId: `t-${id}` }));
      time.set(time.now() + 10);
      recorder.observe(stream(id, { type: "turn_completed", turnId: `t-${id}` }));
    }
    expect(recorder.forAgent("w1")).toBeNull();
    expect(recorder.forAgent("w2")).not.toBeNull();
    expect(recorder.forAgent("w3")).not.toBeNull();
  });
});
