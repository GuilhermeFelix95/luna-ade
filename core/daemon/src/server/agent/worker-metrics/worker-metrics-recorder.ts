import { PARENT_AGENT_ID_LABEL } from "@getluna/protocol/agent-labels";
import type { AgentManagerEvent } from "../agent-manager.js";
import type { AgentUsage } from "../agent-sdk-types.js";

const DEFAULT_MAX_WORKERS = 500;

export type WorkerTurnOutcome = "running" | "completed" | "failed" | "canceled";

export interface WorkerTurnMetric {
  turnId?: string;
  startedAt: number;
  endedAt?: number;
  /** Measured by Luna's clock, so it is the same for every provider. */
  durationMs?: number;
  outcome: WorkerTurnOutcome;
  /** Exactly as the provider reported it. Its meaning differs by provider (see specs/orchestrator.md). */
  usage?: AgentUsage;
}

export interface WorkerMetrics {
  agentId: string;
  parentAgentId: string;
  provider: string;
  model?: string;
  turns: WorkerTurnMetric[];
  /** Sum of the finished turns' durations. */
  totalDurationMs: number;
}

export interface OrchestrationMetrics {
  parentAgentId: string;
  workers: WorkerMetrics[];
  /** Sum of every worker's finished turn time: what the work would take one after another. */
  workerTimeMs: number;
  /** First turn start to last turn end: what the user waited. */
  wallClockMs: number;
  running: number;
}

type AgentStream = Extract<AgentManagerEvent, { type: "agent_stream" }>["event"];

/**
 * Time and reported usage of the agents a parent created, recorded from the manager's events. In
 * memory only: it answers "was that orchestration worth it" while the daemon runs.
 */
export class WorkerMetricsRecorder {
  private readonly now: () => number;
  private readonly maxWorkers: number;
  private readonly workers = new Map<string, WorkerMetrics>();

  public constructor(options: { now?: () => number; maxWorkers?: number } = {}) {
    this.now = options.now ?? Date.now;
    this.maxWorkers = options.maxWorkers ?? DEFAULT_MAX_WORKERS;
  }

  public observe(event: AgentManagerEvent): void {
    if (event.type === "agent_state") {
      this.register(event.agent);
      return;
    }
    if (event.type === "agent_stream") {
      this.recordStream(event.agentId, event.event);
    }
  }

  public forAgent(agentId: string): WorkerMetrics | null {
    return this.workers.get(agentId) ?? null;
  }

  public forParent(parentAgentId: string): OrchestrationMetrics {
    const workers = [...this.workers.values()].filter(
      (worker) => worker.parentAgentId === parentAgentId,
    );
    const turns = workers.flatMap((worker) => worker.turns);
    const ended = turns.filter((turn) => turn.endedAt !== undefined);
    const firstStart = Math.min(...turns.map((turn) => turn.startedAt));
    const lastEnd = Math.max(...ended.map((turn) => turn.endedAt as number));
    return {
      parentAgentId,
      workers,
      workerTimeMs: workers.reduce((sum, worker) => sum + worker.totalDurationMs, 0),
      wallClockMs: ended.length > 0 ? lastEnd - firstStart : 0,
      running: turns.filter((turn) => turn.outcome === "running").length,
    };
  }

  private register(agent: { id: string; provider: string; labels?: Record<string, string> }): void {
    const parentAgentId = agent.labels?.[PARENT_AGENT_ID_LABEL];
    if (!parentAgentId || this.workers.has(agent.id)) return;
    const model = (agent as { config?: { model?: string } }).config?.model;
    this.workers.set(agent.id, {
      agentId: agent.id,
      parentAgentId,
      provider: agent.provider,
      ...(model ? { model } : {}),
      turns: [],
      totalDurationMs: 0,
    });
    this.evictOldest();
  }

  private recordStream(agentId: string, event: AgentStream): void {
    const worker = this.workers.get(agentId);
    if (!worker) return;
    if (event.type === "turn_started") {
      worker.turns.push({
        ...(event.turnId ? { turnId: event.turnId } : {}),
        startedAt: this.now(),
        outcome: "running",
      });
      return;
    }
    if (event.type === "turn_completed") {
      this.finish(worker, event.turnId, "completed", event.usage);
    } else if (event.type === "turn_failed") {
      this.finish(worker, event.turnId, "failed");
    } else if (event.type === "turn_canceled") {
      this.finish(worker, event.turnId, "canceled");
    }
  }

  private finish(
    worker: WorkerMetrics,
    turnId: string | undefined,
    outcome: Exclude<WorkerTurnOutcome, "running">,
    usage?: AgentUsage,
  ): void {
    const turn = worker.turns
      .toReversed()
      .find(
        (candidate) =>
          candidate.outcome === "running" && (turnId === undefined || candidate.turnId === turnId),
      );
    if (!turn) return;
    const endedAt = this.now();
    turn.endedAt = endedAt;
    turn.durationMs = endedAt - turn.startedAt;
    turn.outcome = outcome;
    if (usage) turn.usage = usage;
    worker.totalDurationMs += turn.durationMs;
  }

  /** Drops the oldest workers with no running turn, so a long-lived daemon does not grow forever. */
  private evictOldest(): void {
    for (const [agentId, worker] of this.workers) {
      if (this.workers.size <= this.maxWorkers) return;
      if (worker.turns.some((turn) => turn.outcome === "running")) continue;
      this.workers.delete(agentId);
    }
  }
}
