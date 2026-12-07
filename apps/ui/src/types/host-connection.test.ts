import { describe, expect, it } from "vitest";
import { defaultHostAppearance } from "@/hosts/appearance";
import { parseHostTarget } from "@getluna/protocol/host-target";
import {
  createRemoteSshHostConnection,
  hostConnectionUri,
  normalizeStoredHostProfile,
  orderHostsLocalFirst,
  readHostRegistry,
  resolveActiveHostServerId,
  upsertHostConnectionInProfiles,
  writeHostRegistry,
  type HostConnection,
  type HostProfile,
} from "./host-connection";

function makeHost(serverId: string): HostProfile {
  return {
    serverId,
    label: serverId,
    appearance: defaultHostAppearance(),
    lifecycle: {},
    connections: [],
    preferredConnectionId: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("orderHostsLocalFirst", () => {
  it("moves the local host to the first position", () => {
    const remote = makeHost("srv_remote");
    const local = makeHost("srv_local");
    const anotherRemote = makeHost("srv_another_remote");

    expect(orderHostsLocalFirst([remote, local, anotherRemote], "srv_local")).toEqual([
      local,
      remote,
      anotherRemote,
    ]);
  });

  it("preserves host order when the local host is missing", () => {
    const hosts = [makeHost("srv_remote"), makeHost("srv_another_remote")];

    expect(orderHostsLocalFirst(hosts, "srv_local")).toBe(hosts);
  });

  it("preserves host order when there is no local host", () => {
    const hosts = [makeHost("srv_remote"), makeHost("srv_another_remote")];

    expect(orderHostsLocalFirst(hosts, null)).toBe(hosts);
  });
});

describe("normalizeStoredHostProfile", () => {
  it("loads direct TCP connections stored before TLS and password fields existed", () => {
    const profile = normalizeStoredHostProfile({
      serverId: "srv_old",
      label: "Old Host",
      connections: [
        {
          id: "direct:127.0.0.1:6767",
          type: "directTcp",
          endpoint: "127.0.0.1:6767",
        },
      ],
      preferredConnectionId: "direct:127.0.0.1:6767",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    });

    expect(profile).not.toBeNull();
    expect(profile?.connections[0]).toEqual({
      id: "direct:localhost:6767",
      type: "directTcp",
      endpoint: "localhost:6767",
      useTls: false,
    });
    expect(profile?.connections[0]).not.toHaveProperty("password");
  });

  it("moves a stored direct TCP password to the host profile", () => {
    const profile = normalizeStoredHostProfile({
      serverId: "srv_legacy",
      connections: [{ type: "directTcp", endpoint: "localhost:6767", password: "old-secret" }],
    });
    expect(profile?.password).toBe("old-secret");
    expect(profile?.connections[0]).not.toHaveProperty("password");
  });

  it("drops a connection kind this build doesn't know and keeps the host", () => {
    const profile = normalizeStoredHostProfile({
      serverId: "srv_mixed",
      password: "secret",
      connections: [
        { id: "future:1", type: "futureKind", address: "future.example.com" },
        { id: "direct:lan:6767", type: "directTcp", endpoint: "lan:6767", futureField: true },
        { id: "direct:remote:6767", type: "directTcp", endpoint: "remote:6767" },
      ],
      preferredConnectionId: "direct:remote:6767",
    });

    expect(profile?.password).toBe("secret");
    expect(profile?.connections).toEqual([
      { id: "direct:remote:6767", type: "directTcp", endpoint: "remote:6767", useTls: false },
    ]);
    expect(profile?.preferredConnectionId).toBe("direct:remote:6767");
  });

  ;

  ;

  it("gives a host stored before appearance existed the default appearance without an icon key", () => {
    const profile = normalizeStoredHostProfile({
      serverId: "srv_old",
      connections: [
        { id: "socket:/tmp/luna.sock", type: "directSocket", path: "/tmp/luna.sock" },
      ],
    });

    expect(profile?.appearance).toEqual({ color: "none", badgeDisplay: null });
    expect(profile && "icon" in profile.appearance).toBe(false);
  });

  it("loads a stored appearance the user chose", () => {
    const profile = normalizeStoredHostProfile({
      serverId: "srv_new",
      appearance: { color: "teal", icon: "laptop", badgeDisplay: "icon" },
      connections: [
        { id: "socket:/tmp/luna.sock", type: "directSocket", path: "/tmp/luna.sock" },
      ],
    });

    expect(profile?.appearance).toEqual({ color: "teal", icon: "laptop", badgeDisplay: "icon" });
  });

  it("preserves an unknown stored icon intact without dropping the saved host", () => {
    const profile = normalizeStoredHostProfile({
      serverId: "srv_future_icon",
      appearance: { color: "violet", icon: "future-device", badgeDisplay: "name" },
      connections: [
        { id: "socket:/tmp/luna.sock", type: "directSocket", path: "/tmp/luna.sock" },
      ],
    });

    expect(profile?.appearance).toEqual({
      color: "violet",
      icon: "future-device",
      badgeDisplay: "name",
    });
  });

  it("normalizes stored Remote SSH connection parameters", () => {
    const profile = normalizeStoredHostProfile({
      serverId: "srv_ssh",
      connections: [
        {
          type: "remoteSsh",
          host: " deploy@example.com ",
          sshPort: 2222,
          daemonPort: 7777,
        },
      ],
    });

    expect(profile?.connections[0]).toEqual({
      id: "ssh:deploy%40example.com:2222:7777",
      type: "remoteSsh",
      host: "deploy@example.com",
      sshPort: 2222,
      daemonPort: 7777,
    });
  });
});

describe("readHostRegistry and writeHostRegistry", () => {
  const direct: HostConnection = {
    id: "direct:lan:6767",
    type: "directTcp",
    endpoint: "lan:6767",
    useTls: false,
  };
  const future = { id: "future:1", type: "futureKind", address: "future.example.com" };

  it("writes back every entry it could not read", () => {
    const unreadableHost = { serverId: "srv_future", connections: [future] };
    const hostWithFutureField = { serverId: "srv_field", connections: [direct], futureField: 1 };
    const stored = [
      { ...makeHost("srv_a"), connections: [direct, future] },
      unreadableHost,
      hostWithFutureField,
      "not a host",
    ];

    const { hosts, unreadable } = readHostRegistry(stored);
    expect(hosts.map((host) => host.serverId)).toEqual(["srv_a"]);
    expect(hosts[0]?.connections).toEqual([direct]);

    expect(writeHostRegistry(hosts, unreadable)).toEqual([
      { ...hosts[0], connections: [direct, future] },
      unreadableHost,
      hostWithFutureField,
      "not a host",
    ]);
  });

  it("writes a host saved again by this build in place of the entry it could not read", () => {
    const { hosts, unreadable } = readHostRegistry([{ serverId: "srv_a", connections: [future] }]);
    expect(hosts).toEqual([]);

    const saved = { ...makeHost("srv_a"), connections: [direct] };
    expect(writeHostRegistry([saved], unreadable)).toEqual([saved]);
  });

  it("moves a stored direct TCP password to its host next to a connection it can't read", () => {
    const registry = readHostRegistry([
      {
        serverId: "srv_legacy",
        connections: [future, { type: "directTcp", endpoint: "lan:6767", password: "old-secret" }],
      },
    ]);

    expect(registry.movedConnectionPassword).toBe(true);
    expect(registry.hosts[0]?.password).toBe("old-secret");
    expect(registry.hosts[0]?.connections).toEqual([direct]);
  });
});

describe("createRemoteSshHostConnection", () => {
  it("keeps optional SSH settings absent", () => {
    expect(createRemoteSshHostConnection({ host: "build-box" })).toEqual({
      id: "ssh:build-box::",
      type: "remoteSsh",
      host: "build-box",
    });
  });

  it("rejects invalid SSH destinations and ports", () => {
    expect(() => createRemoteSshHostConnection({ host: "" })).toThrow("SSH host is required");
    expect(() => createRemoteSshHostConnection({ host: "bad host" })).toThrow(
      "SSH host is invalid",
    );
    expect(() => createRemoteSshHostConnection({ host: "build-box", sshPort: 70000 })).toThrow(
      "SSH port must be between 1 and 65535",
    );
    expect(() => createRemoteSshHostConnection({ host: "build-box", daemonPort: 0 })).toThrow(
      "Daemon port must be between 1 and 65535",
    );
  });
});

describe("upsertHostConnectionInProfiles", () => {
  const connection: HostConnection = {
    id: "socket:/tmp/luna.sock",
    type: "directSocket",
    path: "/tmp/luna.sock",
  };

  it.each([false, true])(
    "keeps destinations distinct when a persisted route shares an origin (C already saved: %s)",
    (savedC) => {
      const route: HostConnection = { id: "via:srv_a", type: "routed", originServerId: "srv_a" };
      const directB: HostConnection = {
        id: "direct:b:6767",
        type: "directTcp",
        endpoint: "b:6767",
      };
      const directC: HostConnection = {
        id: "direct:c:6767",
        type: "directTcp",
        endpoint: "c:6767",
      };
      const b: HostProfile = {
        ...makeHost("srv_b"),
        label: "My B",
        connections: [route, directB],
        preferredConnectionId: route.id,
      };
      const c: HostProfile = {
        ...makeHost("srv_c"),
        label: "My C",
        connections: [directC],
        preferredConnectionId: directC.id,
      };
      const { profiles } = upsertHostConnectionInProfiles({
        profiles: savedC ? [b, c] : [b],
        serverId: "srv_c",
        label: "Fleet C",
        connection: route,
      });
      expect(profiles).toHaveLength(2);
      expect(profiles[0]).toEqual(b);
      expect(profiles[1]).toMatchObject({
        serverId: "srv_c",
        label: savedC ? "My C" : "Fleet C",
        connections: savedC ? [directC, route] : [route],
        preferredConnectionId: savedC ? directC.id : route.id,
      });
      expect(
        upsertHostConnectionInProfiles({
          profiles,
          serverId: "srv_b",
          label: "Fleet B",
          connection: route,
        }).profiles,
      ).toBe(profiles);
    },
  );

  it("gives a newly discovered host the default appearance", () => {
    const {
      profiles: [profile],
    } = upsertHostConnectionInProfiles({
      profiles: [],
      serverId: "srv_new",
      connection,
    });

    expect(profile.appearance).toEqual({ color: "none", badgeDisplay: null });
    expect("icon" in profile.appearance).toBe(false);
  });

  it("keeps the appearance the user chose when the host reconnects", () => {
    const existing: HostProfile = {
      ...makeHost("srv_known"),
      appearance: { color: "amber", icon: "workstation", badgeDisplay: "hidden" },
      connections: [],
    };

    const {
      profiles: [profile],
    } = upsertHostConnectionInProfiles({
      profiles: [existing],
      serverId: "srv_known",
      connection,
    });

    expect(profile.appearance).toEqual({
      color: "amber",
      icon: "workstation",
      badgeDisplay: "hidden",
    });
  });

  it("replaces a direct connection when its settings change", () => {
    const existingConnection: HostConnection = {
      id: "direct:example.test:6767",
      type: "directTcp",
      endpoint: "example.test:6767",
      useTls: false,
    };
    const existing: HostProfile = {
      ...makeHost("srv_known"),
      password: "old-secret",
      connections: [existingConnection],
      preferredConnectionId: existingConnection.id,
    };
    const replacement: HostConnection = {
      ...existingConnection,
      useTls: true,
    };

    const {
      profiles: [profile],
    } = upsertHostConnectionInProfiles({
      profiles: [existing],
      serverId: "srv_known",
      connection: replacement,
      password: "new-secret",
    });

    expect(profile.connections).toEqual([replacement]);
    expect("password" in profile.connections[0]!).toBe(false);
    expect(profile.password).toBe("new-secret");
    expect(profile.preferredConnectionId).toBe(replacement.id);
  });
});

;

;

describe("resolveActiveHostServerId", () => {
  it("uses the selected host when one is set", () => {
    expect(
      resolveActiveHostServerId({
        selectedServerId: "srv_selected",
        localServerId: "srv_local",
        hosts: [makeHost("srv_local"), makeHost("srv_selected")],
        orderedHosts: [makeHost("srv_local"), makeHost("srv_selected")],
      }),
    ).toBe("srv_selected");
  });

  it("falls back to the local host when it is connected", () => {
    expect(
      resolveActiveHostServerId({
        selectedServerId: null,
        localServerId: "srv_local",
        hosts: [makeHost("srv_local"), makeHost("srv_remote")],
        orderedHosts: [makeHost("srv_local"), makeHost("srv_remote")],
      }),
    ).toBe("srv_local");
  });

  it("skips a stopped local daemon and uses the first connected host", () => {
    // Regression: a stopped local daemon's serverId persists but isn't in `hosts`.
    // Falling back to it would resolve the section to an unknown id ("host not found").
    expect(
      resolveActiveHostServerId({
        selectedServerId: null,
        localServerId: "srv_local_stopped",
        hosts: [makeHost("srv_remote")],
        orderedHosts: [makeHost("srv_remote")],
      }),
    ).toBe("srv_remote");
  });

  it("returns null when no hosts are connected", () => {
    expect(
      resolveActiveHostServerId({
        selectedServerId: null,
        localServerId: "srv_local_stopped",
        hosts: [],
        orderedHosts: [],
      }),
    ).toBeNull();
  });

  it("ignores a selected host that is not connected", () => {
    // A stale selection (e.g. the host was removed) must not be used unless it is
    // currently connected, or the section resolves to an unknown id ("host not found").
    expect(
      resolveActiveHostServerId({
        selectedServerId: "srv_stale_selection",
        localServerId: null,
        hosts: [makeHost("srv_remote")],
        orderedHosts: [makeHost("srv_remote")],
      }),
    ).toBe("srv_remote");
  });

  it("falls through a disconnected selection to the connected local host", () => {
    expect(
      resolveActiveHostServerId({
        selectedServerId: "srv_stale_selection",
        localServerId: "srv_local",
        hosts: [makeHost("srv_local"), makeHost("srv_remote")],
        orderedHosts: [makeHost("srv_local"), makeHost("srv_remote")],
      }),
    ).toBe("srv_local");
  });
});

;

describe("upsertHostConnectionInProfiles identity replacement", () => {
  ;
});
