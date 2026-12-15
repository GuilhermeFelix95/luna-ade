// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const runtimeStore = vi.hoisted(() => ({
  snapshot: {
    connectionStatus: "online" as "online" | "offline",
    lastError: null as string | null,
    probeByConnectionId: new Map<string, string>(),
  },
  listeners: new Set<() => void>(),
}));

vi.mock("@/runtime/host-runtime", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (listener: () => void) => {
    runtimeStore.listeners.add(listener);
    return () => runtimeStore.listeners.delete(listener);
  };
  return {
    useHostRuntimeConnectionStatus: (_serverId: string) =>
      useSyncExternalStore(
        subscribe,
        () => runtimeStore.snapshot.connectionStatus,
        () => runtimeStore.snapshot.connectionStatus,
      ),
    useHostRuntimeLastError: (_serverId: string) =>
      useSyncExternalStore(
        subscribe,
        () => runtimeStore.snapshot.lastError,
        () => runtimeStore.snapshot.lastError,
      ),
  };
});

import { useWorkspaceRouteState } from "./use-workspace-route-state";
import type { WorkspaceDescriptor } from "@/stores/session-store";

const workspace = { id: "workspace-1" } as WorkspaceDescriptor;
const input = {
  serverId: "host-1",
  hostName: "Laptop",
  workspace,
  hasHydratedWorkspaces: true,
  hasRestoredCachedDirectory: true,
  recovery: { kind: "idle" as const },
};

function updateHostSnapshot(patch: Partial<typeof runtimeStore.snapshot>): void {
  runtimeStore.snapshot = { ...runtimeStore.snapshot, ...patch };
  for (const listener of runtimeStore.listeners) listener();
}

afterEach(() => {
  runtimeStore.snapshot = {
    connectionStatus: "online",
    lastError: null,
    probeByConnectionId: new Map(),
  };
  runtimeStore.listeners.clear();
});

describe("useWorkspaceRouteState", () => {
  it("does not render the workspace route for an unrelated host probe update", () => {
    let renderCount = 0;
    const { result } = renderHook(() => {
      renderCount += 1;
      return useWorkspaceRouteState(input);
    });

    act(() => updateHostSnapshot({ probeByConnectionId: new Map([["connection-1", "ok"]]) }));

    expect(result.current).toEqual({ kind: "ready" });
    expect(renderCount).toBe(1);
  });

  it("updates the workspace route when its host connection changes", () => {
    let renderCount = 0;
    const { result } = renderHook(() => {
      renderCount += 1;
      return useWorkspaceRouteState(input);
    });

    act(() => updateHostSnapshot({ connectionStatus: "offline", lastError: "Connection lost" }));

    expect(result.current).toEqual({
      kind: "reconnecting",
      hostName: "Laptop",
      connectionStatus: "offline",
      lastError: "Connection lost",
    });
    expect(renderCount).toBe(2);

    act(() => updateHostSnapshot({ lastError: "Connection timed out" }));
    expect(result.current).toMatchObject({
      kind: "reconnecting",
      lastError: "Connection timed out",
    });

    act(() => updateHostSnapshot({ connectionStatus: "online", lastError: null }));
    expect(result.current).toEqual({ kind: "ready" });
  });
});
