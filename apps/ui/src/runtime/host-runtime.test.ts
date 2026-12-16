import { afterEach, describe, expect, it, vi } from "vitest";
import type { HostConnection } from "@/types/host-connection";
import { HostRuntimeStore, readInitialDaemonConnectionHint } from "./host-runtime";
import { projectIconCache } from "@/projects/icon-cache";
import { readDesktopManagedLocalCredential } from "@/desktop/daemon/local-credential";

it("requests the managed connection credential through desktop main without a web hint", async () => {
  const requests: string[] = [];
  const connection: HostConnection = {
    id: "direct:localhost:6767",
    type: "directTcp",
    endpoint: "localhost:6767",
  };
  let token = "local-token";
  const invoke = async (listen: string) => {
    requests.push(listen);
    return token;
  };
  expect(
    await readDesktopManagedLocalCredential({ serverId: "srv-local", connection }, invoke),
  ).toBe("local-token");
  token = "rotated-token";
  expect(
    await readDesktopManagedLocalCredential({ serverId: "srv-local", connection }, invoke),
  ).toBe("rotated-token");
  expect(requests).toEqual(["localhost:6767", "localhost:6767"]);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  delete (globalThis as Record<string, unknown>).__LUNA_INITIAL_DAEMON_CONNECTION__;
  delete (globalThis as { window?: unknown }).window;
});

it("finishes host bootstrap without waiting for the icon cache", async () => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  vi.spyOn(projectIconCache, "restore").mockReturnValue(pending);
  const storage = {
    getItem: async (key: string) => (key === "@luna:e2e" ? "true" : null),
    setItem: async () => {},
    removeItem: async () => {},
  };
  const store = new HostRuntimeStore({ storage });
  const outcome = await Promise.race([
    store.boot().then(() => "ready"),
    new Promise<string>((resolve) => setTimeout(() => resolve("blocked"), 100)),
  ]);
  finish();
  expect(outcome).toBe("ready");
  expect(store.getHostRegistryStatus()).toBe("ready");
});

describe("readInitialDaemonConnectionHint", () => {
  it("returns null when no hint is present", () => {
    expect(readInitialDaemonConnectionHint({ isWebRuntime: true })).toBeNull();
  });

  it("parses a valid listen-only hint", () => {
    (globalThis as Record<string, unknown>).__LUNA_INITIAL_DAEMON_CONNECTION__ = {
      listen: "localhost:6767",
    };
    expect(readInitialDaemonConnectionHint({ isWebRuntime: true })).toEqual({
      listen: "localhost:6767",
      useTls: false,
    });
  });

  it("preserves useTls when explicitly true", () => {
    (globalThis as Record<string, unknown>).__LUNA_INITIAL_DAEMON_CONNECTION__ = {
      listen: "luna.example.com:443",
      useTls: true,
    };
    expect(readInitialDaemonConnectionHint({ isWebRuntime: true })).toEqual({
      listen: "luna.example.com:443",
      useTls: true,
    });
  });

  it("ignores invalid shapes", () => {
    (globalThis as Record<string, unknown>).__LUNA_INITIAL_DAEMON_CONNECTION__ = "localhost:6767";
    expect(readInitialDaemonConnectionHint({ isWebRuntime: true })).toBeNull();

    (globalThis as Record<string, unknown>).__LUNA_INITIAL_DAEMON_CONNECTION__ = {
      useTls: true,
    };
    expect(readInitialDaemonConnectionHint({ isWebRuntime: true })).toBeNull();
  });
});
