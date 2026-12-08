import type { DaemonClientConfig } from "@getluna/client/internal/daemon-client";
import type { DaemonConnectionDependencies, DaemonProbeClient } from "./test-daemon-connection";
import { createHostLogger } from "@/runtime/host-logger";
import { describe, expect, it } from "vitest";
import { buildClientConfig, connectAndProbe } from "./test-daemon-connection";

class FakeDaemonClient implements DaemonProbeClient {
  readonly lastError: string | null;
  private connected = false;

  constructor(
    private readonly probe: FakeDaemonProbe,
    readonly config: DaemonClientConfig,
  ) {
    this.lastError = probe.nextLastError;
  }

  async connect(): Promise<void> {
    if (this.probe.nextConnectError) {
      throw this.probe.nextConnectError;
    }
    this.connected = true;
  }

  getLastServerInfoMessage() {
    if (!this.connected) return null;
    return {
      serverId: "srv_probe_test",
      hostname: "probe-host",
    };
  }

  async close(): Promise<void> {
    this.connected = false;
    this.probe.closedClients.push(this);
  }
}

class FakeDaemonProbe {
  diagnosticLines: string[] = [];
  createdClients: FakeDaemonClient[] = [];
  closedClients: FakeDaemonClient[] = [];
  clientIdsRequested = 0;
  nextConnectError: Error | null = null;
  nextLastError: string | null = null;

  readonly deps: DaemonConnectionDependencies<FakeDaemonClient> = {
    createLogger: (readServerId) => {
      const capture = (...values: unknown[]) => {
        this.diagnosticLines.push(values.map(String).join(" "));
      };
      return createHostLogger(readServerId, { log: capture, warn: capture, error: capture });
    },
    getClientId: async () => {
      this.clientIdsRequested += 1;
      return "cid_shared_probe_test";
    },
    resolveAppVersion: () => null,
    createDesktopTransportFactory: () => null,
    buildDesktopTransportUrl: (target) => {
      if (target.transportType === "ssh") {
        return `luna+desktop://ssh?host=${encodeURIComponent(target.host)}`;
      }
      return `luna+desktop://${target.transportType}?path=${encodeURIComponent(target.transportPath)}`;
    },
    createClient: (config) => {
      const client = new FakeDaemonClient(this, config);
      this.createdClients.push(client);
      return client;
    },
  };

  failNextConnection(error: Error, lastError: string | null): void {
    this.nextConnectError = error;
    this.nextLastError = lastError;
  }

  createdConfigs(): DaemonClientConfig[] {
    return this.createdClients.map((client) => client.config);
  }
}

describe("daemon connection probe", () => {
  it("connects using the direct endpoint and returns the daemon identity", async () => {
    const probe = new FakeDaemonProbe();
    const config = await buildClientConfig(
      { id: "direct", type: "directTcp", endpoint: "example.test:6767", useTls: true },
      undefined,
      {},
      probe.deps,
    );
    const result = await connectAndProbe(config, 1_000, probe.deps);
    expect(config.url).toBe("wss://example.test:6767/ws");
    expect(result.serverId).toBe("srv_probe_test");
    expect(result.hostname).toBe("probe-host");
    await result.client.close();
    expect(probe.closedClients).toEqual([result.client]);
  });

  it("closes the client when connecting fails", async () => {
    const probe = new FakeDaemonProbe();
    probe.failNextConnection(new Error("connection refused"), "connection refused");
    const config = await buildClientConfig(
      { id: "direct", type: "directTcp", endpoint: "example.test:6767" },
      undefined,
      {},
      probe.deps,
    );
    await expect(connectAndProbe(config, 1_000, probe.deps)).rejects.toThrow("connection refused");
    expect(probe.closedClients).toEqual(probe.createdClients);
  });
});
