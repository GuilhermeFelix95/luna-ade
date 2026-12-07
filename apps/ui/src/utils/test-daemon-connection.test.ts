import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DaemonClientConfig } from "@getluna/client/internal/daemon-client";
import { DaemonAuthenticationError } from "@getluna/client/internal/daemon-client";
import type { DaemonConnectionDependencies, DaemonProbeClient } from "./test-daemon-connection";
import { createHostLogger } from "@/runtime/host-logger";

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

;
