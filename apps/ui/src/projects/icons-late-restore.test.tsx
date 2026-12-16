import React from "react";
import { JSDOM } from "jsdom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const deferred = vi.hoisted(() => ({
  finish: undefined as undefined | ((value: string | null) => void),
}));
vi.mock("./icon-cache-storage", () => ({
  projectIconCacheStorage: {
    getItem: () =>
      new Promise<string | null>((resolve) => {
        deferred.finish = resolve;
      }),
    setItem: async () => {},
  },
}));
vi.mock("@/runtime/host-features", () => ({
  useHostFeatureAvailabilityMap: () => new Map([["host", true]]),
}));
vi.mock("@/runtime/host-runtime", () => ({
  getHostRuntimeStore: () => ({ getClient: () => null, getSnapshot: () => null }),
  isHostRuntimeConnected: () => false,
  useHostRuntimeClient: () => null,
  useHostRuntimeIsConnected: () => false,
}));
import { projectIconCache } from "./icon-cache";
import { useProjectIcons } from "./icons";

beforeEach(() => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("navigator", dom.window.navigator);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows an offline project icon when the background restore finishes", async () => {
  const target = {
    projectViewKey: "view",
    serverId: "host",
    projectId: "project",
    iconWorkingDir: "/repo",
    iconRevision: "v1",
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  projectIconCache.setHosts(["host"]);
  const restoring = projectIconCache.restore();
  const { result } = renderHook(() => useProjectIcons({ projects: [target] }), { wrapper });
  expect(result.current.get("view")).toBeNull();
  await act(async () => {
    deferred.finish?.(
      JSON.stringify({
        version: 1,
        entries: [
          {
            serverId: "host",
            projectId: "project",
            revision: "v1",
            icon: { data: "aWNvbg==", mimeType: "image/png" },
          },
        ],
      }),
    );
    await restoring;
  });
  expect(projectIconCache.readTarget(target)).toEqual({
    hit: true,
    icon: { data: "aWNvbg==", mimeType: "image/png" },
  });
  await waitFor(() => expect(result.current.get("view")).toBe("data:image/png;base64,aWNvbg=="));
  client.clear();
});
