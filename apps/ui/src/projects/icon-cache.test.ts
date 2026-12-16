import { describe, expect, it, vi } from "vitest";
import type { DaemonClient } from "@getluna/client/internal/daemon-client";
import { createProjectIconTarget } from "./icon-target";
import { ProjectIconCache, type ProjectIconCacheStorage } from "./icon-cache";

class MemoryStorage implements ProjectIconCacheStorage {
  readonly values = new Map<string, string>();
  async getItem(key: string): Promise<string | null> {
    return this.values.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
    this.values.set(key, value);
  }
}

const target = createProjectIconTarget({
  projectViewKey: "project-view",
  placement: {
    serverId: "host-a",
    projectId: "project-a",
    iconWorkingDir: "/project-a",
    iconRevision: "revision-a",
  },
});
if (!target) throw new Error("Expected project icon target");
const icon = { data: "aWNvbg==", mimeType: "image/png" };

function clientWith(iconResult: typeof icon | null) {
  return {
    getProjectIcon: async () => ({ requestId: "icon", icon: iconResult }),
  } as unknown as DaemonClient;
}

describe("ProjectIconCache", () => {
  it("uses the shared target revision in its query key", () => {
    const cache = new ProjectIconCache(new MemoryStorage());

    expect(cache.query(target, true, () => null, false).queryKey).toEqual([
      "projectIcon",
      "host-a",
      "project-a",
      "revision-a",
    ]);
  });

  it("resolves, persists, and hydrates an icon before a host connects", async () => {
    const storage = new MemoryStorage();
    const writer = new ProjectIconCache(storage);
    writer.setHosts([target.serverId]);
    await writer.query(target, true, () => clientWith(icon), true).queryFn();
    await writer.flush();

    const reader = new ProjectIconCache(storage);
    reader.setHosts([target.serverId]);
    await reader.restore();

    expect(reader.query(target, true, () => null, false).initialData).toEqual(icon);
  });

  it("persists an explicit no-icon result", async () => {
    const storage = new MemoryStorage();
    const writer = new ProjectIconCache(storage);
    writer.setHosts([target.serverId]);
    await writer.query(target, true, () => clientWith(null), true).queryFn();
    await writer.flush();

    const reader = new ProjectIconCache(storage);
    reader.setHosts([target.serverId]);
    await reader.restore();
    expect(reader.query(target, true, () => null, false)).toHaveProperty("initialData", null);
  });

  it("misses only the project whose revision changed", async () => {
    const cache = new ProjectIconCache(new MemoryStorage());
    const other = { ...target, projectId: "project-b" };
    await cache.query(target, true, () => clientWith(icon), true).queryFn();
    await cache.query(other, true, () => clientWith(null), true).queryFn();

    expect(
      cache.query({ ...target, iconRevision: "revision-b" }, true, () => null, false),
    ).not.toHaveProperty("initialData");
    expect(cache.query(other, true, () => null, false)).toHaveProperty("initialData", null);
  });

  it("keeps a freshly fetched icon if an older persisted value finishes loading later", async () => {
    const original = new MemoryStorage();
    const writer = new ProjectIconCache(original);
    writer.setHosts([target.serverId]);
    await writer.query(target, true, () => clientWith(icon), true).queryFn();
    await writer.flush();

    let finishRead!: (value: string | null) => void;
    const delayed = new Promise<string | null>((resolve) => {
      finishRead = resolve;
    });
    const cache = new ProjectIconCache({ getItem: () => delayed, setItem: async () => {} });
    cache.setHosts([target.serverId]);
    const listener = vi.fn();
    cache.subscribe(listener);
    const restoring = cache.restore();
    const fresh = { ...icon, data: "bmV3" };
    await cache.query(target, true, () => clientWith(fresh), true).queryFn();
    finishRead([...original.values.values()][0]);
    await restoring;
    expect(cache.query(target, true, () => null, false).initialData).toEqual(fresh);
    expect(listener).toHaveBeenCalled();
    await cache.flush();
  });

  it("notifies subscribers when a persisted icon becomes available", async () => {
    const storage = new MemoryStorage();
    const writer = new ProjectIconCache(storage);
    writer.setHosts([target.serverId]);
    await writer.query(target, true, () => clientWith(icon), true).queryFn();
    await writer.flush();
    const reader = new ProjectIconCache(storage);
    reader.setHosts([target.serverId]);
    const listener = vi.fn();
    reader.subscribe(listener);
    await reader.restore();
    expect(listener).toHaveBeenCalledOnce();
    expect(reader.query(target, true, () => null, false).initialData).toEqual(icon);
  });

  it("does not overwrite persisted entries while their restore is still pending", async () => {
    const storage = new MemoryStorage();
    const writer = new ProjectIconCache(storage);
    writer.setHosts([target.serverId]);
    await writer.query(target, true, () => clientWith(icon), true).queryFn();
    await writer.flush();
    const oldData = [...storage.values.values()][0];
    let finishRead!: (value: string | null) => void;
    const delayed = new Promise<string | null>((resolve) => {
      finishRead = resolve;
    });
    const write = vi.fn(async () => {});
    const reader = new ProjectIconCache({ getItem: () => delayed, setItem: write });
    reader.setHosts([target.serverId]);
    const restoring = reader.restore();
    const other = { ...target, projectId: "project-b" };
    await reader.query(other, true, () => clientWith(icon), true).queryFn();
    const flushing = reader.flush();
    await Promise.resolve();
    expect(write).not.toHaveBeenCalled();
    finishRead(oldData);
    await Promise.all([restoring, flushing]);
    expect(reader.query(target, true, () => null, false).initialData).toEqual(icon);
    expect(write).toHaveBeenCalledOnce();
  });
});
