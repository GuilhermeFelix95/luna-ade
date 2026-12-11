import { describe, expect, it } from "vitest";
import type { GroupableItem } from "../grouping";
import { buildOverviewGroup, getOverviewGroupStatus } from "./model";

type ToolStatus = "running" | "completed" | "failed" | "canceled";

function toolCall(id: string, status: ToolStatus): GroupableItem {
  return {
    kind: "tool_call",
    id,
    timestamp: new Date("2026-01-01T00:00:00.000Z"),
    payload: {
      source: "agent",
      data: {
        provider: "claude",
        callId: id,
        name: "inspect_provider",
        status,
        error: status === "failed" ? "boom" : null,
        detail: { type: "unknown", input: null, output: null },
      },
    },
  };
}

function thought(id: string, status: "loading" | "ready"): GroupableItem {
  return {
    kind: "thought",
    id,
    text: "Reading",
    timestamp: new Date("2026-01-01T00:00:00.000Z"),
    status,
  };
}

describe("getOverviewGroupStatus", () => {
  it("is completed when every call finished", () => {
    expect(getOverviewGroupStatus([toolCall("1", "completed"), thought("2", "ready")])).toBe(
      "completed",
    );
    expect(getOverviewGroupStatus([toolCall("1", "canceled")])).toBe("completed");
    expect(getOverviewGroupStatus([])).toBe("completed");
  });

  it("is running while any call is running or a thought is not ready", () => {
    expect(getOverviewGroupStatus([toolCall("1", "completed"), toolCall("2", "running")])).toBe(
      "running",
    );
    expect(getOverviewGroupStatus([toolCall("1", "running"), thought("2", "ready")])).toBe(
      "running",
    );
    expect(getOverviewGroupStatus([thought("1", "loading")])).toBe("running");
  });

  it("error wins over running and completed", () => {
    expect(getOverviewGroupStatus([toolCall("1", "failed"), toolCall("2", "completed")])).toBe(
      "error",
    );
    expect(getOverviewGroupStatus([toolCall("1", "running"), toolCall("2", "failed")])).toBe(
      "error",
    );
  });

  it("keeps loading when an error and a running call coexist", () => {
    const run = {
      id: "1",
      calls: [toolCall("1", "running"), toolCall("2", "failed")],
      latest: toolCall("1", "running"),
      isSealed: false,
    };
    const group = buildOverviewGroup(run);
    expect(group.status).toBe("error");
    expect(group.isLoading).toBe(true);
  });
});
