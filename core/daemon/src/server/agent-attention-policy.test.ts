import { describe, expect, it } from "vitest";
import { computeNotificationPlan, type ClientPresenceState } from "./agent-attention-policy.js";

const NOW = 1_000_000;
const FOCUSED_AGENT = { kind: "agent" as const, id: "agent-1" };

function client(overrides: Partial<ClientPresenceState> = {}): ClientPresenceState {
  return {
    appVisible: false,
    lastActivityAtMs: NOW - 5_000,
    focusedAgentId: null,
    focusedTerminalId: null,
    ...overrides,
  };
}

describe("computeNotificationPlan", () => {
  it("has no recipient when no desktop client is present", () => {
    expect(
      computeNotificationPlan({ allStates: [], focusTarget: FOCUSED_AGENT, nowMs: NOW }),
    ).toEqual({ inAppRecipientIndex: null });
  });

  it("suppresses an in-app notification when a visible client is focused on the target", () => {
    expect(
      computeNotificationPlan({
        allStates: [client({ appVisible: true, focusedAgentId: "agent-1" })],
        focusTarget: FOCUSED_AGENT,
        nowMs: NOW,
      }),
    ).toEqual({ inAppRecipientIndex: null });
  });

  it("chooses the most recently active present client", () => {
    expect(
      computeNotificationPlan({
        allStates: [
          client({ lastActivityAtMs: NOW - 10_000 }),
          client({ lastActivityAtMs: NOW - 1_000 }),
        ],
        focusTarget: FOCUSED_AGENT,
        nowMs: NOW,
      }),
    ).toEqual({ inAppRecipientIndex: 1 });
  });

  it("ignores stale clients", () => {
    expect(
      computeNotificationPlan({
        allStates: [client({ lastActivityAtMs: NOW - 200_000 })],
        focusTarget: FOCUSED_AGENT,
        nowMs: NOW,
      }),
    ).toEqual({ inAppRecipientIndex: null });
  });
});
