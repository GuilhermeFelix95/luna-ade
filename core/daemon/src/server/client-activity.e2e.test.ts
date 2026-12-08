import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createTestLunaDaemon, type TestLunaDaemon } from "./test-utils/luna-daemon.js";
import { DaemonClient } from "./test-utils/daemon-client.js";
import type { AgentStreamEventPayload } from "@getluna/protocol/messages";
import type { AgentSnapshotPayload } from "./messages.js";
import { PRESENCE_THRESHOLD_MS } from "./agent-attention-policy.js";

/**
 * Tests for client activity tracking and in-app attention delivery.
 *
 * Core UX principle: One person may have multiple desktop clients open.
 * We want to notify them where they'll see it.
 *
 * Rules:
 * 1. If a present client is focused on the agent â†’ no notification
 * 2. Otherwise, notify the most recently active present client
 * 3. If no client is present â†’ do not send a client notification
 *
 * Heartbeat contains:
 * - deviceType: "web"
 * - focusedAgentId: which agent they're looking at (null if app not visible)
 * - lastActivityAt: timestamp of last user interaction
 * - appVisible: whether the app/tab is in foreground
 */
describe("client activity tracking", () => {
  const TEST_PROVIDER = "claude";
  const TEST_MODEL = "haiku";
  const TEST_CWD = "/tmp";
  let daemon: TestLunaDaemon;
  let client1: DaemonClient;
  let client2: DaemonClient;

  beforeEach(async () => {
    daemon = await createTestLunaDaemon();
  });

  afterEach(async () => {
    if (client1) await client1.close().catch(() => {});
    if (client2) await client2.close().catch(() => {});
    await daemon.close();
  }, 30000);

  async function createClient(): Promise<DaemonClient> {
    const client = new DaemonClient({
      url: `ws://127.0.0.1:${daemon.port}/ws`,
      messageQueueLimit: null,
    });
    await client.connect();
    await client.observeEvents(["agent_attention_required"], { notifications: true }).ready;
    return client;
  }

  async function createAgent(params: {
    client: DaemonClient;
    title: string;
  }): Promise<AgentSnapshotPayload> {
    return params.client.createAgent({
      provider: TEST_PROVIDER,
      model: TEST_MODEL,
      cwd: TEST_CWD,
      title: params.title,
      labels: { surface: "activity-test" },
    });
  }

  function waitForAttentionRequired(
    client: DaemonClient,
    agentId: string,
    timeout = 60000,
  ): Promise<Extract<AgentStreamEventPayload, { type: "attention_required" }>> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`Timeout waiting for attention_required (${timeout}ms)`));
      }, timeout);

      const cleanup = client.onAgentAttentionRequired((notification) => {
        if (notification.agentId !== agentId) return;
        clearTimeout(timer);
        cleanup();
        resolve({ type: "attention_required", ...notification });
      });
    });
  }

  function waitForAssistantTimeline(
    client: DaemonClient,
    agentId: string,
    timeout = 60000,
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`Timeout waiting for assistant timeline (${timeout}ms)`));
      }, timeout);

      const cleanup = client.subscribeAgentTimeline(agentId, (msg) => {
        if (msg.type !== "agent_stream") return;
        if (msg.payload.agentId !== agentId) return;
        if (msg.payload.event.type !== "timeline") return;
        const item = msg.payload.event.item;
        if (item.type !== "assistant_message") return;

        clearTimeout(timer);
        cleanup();
        resolve(item.text);
      });
    });
  }

  // ===========================================================================
  // SINGLE CLIENT SCENARIOS
  // ===========================================================================

  describe("single client - basic cases", () => {
    test("no notification when actively focused on agent", async () => {
      client1 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "Active Focus Test",
      });

      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: agent.id,
        lastActivityAt: new Date().toISOString(),
        appVisible: true,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attentionPromise = waitForAttentionRequired(client1, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const attention = await attentionPromise;

      expect(attention.reason).toBe("finished");
      expect(attention.shouldNotify).toBe(false);
    }, 120000);

    test("notification when focused on different agent", async () => {
      client1 = await createClient();

      const agent1 = await createAgent({ client: client1, title: "Agent 1" });

      const agent2 = await createAgent({ client: client1, title: "Agent 2" });

      // User is looking at agent2, not agent1
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: agent2.id,
        lastActivityAt: new Date().toISOString(),
        appVisible: true,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attentionPromise = waitForAttentionRequired(client1, agent1.id);
      await client1.sendMessage(agent1.id, "Say 'hello' and nothing else");

      const attention = await attentionPromise;

      expect(attention.reason).toBe("finished");
      expect(attention.shouldNotify).toBe(true);
    }, 120000);

    test("notification when app is not visible but activity is recent", async () => {
      client1 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "App Hidden Test",
      });

      // User switched away from the app but was active recently.
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null, // null because app not visible
        lastActivityAt: new Date().toISOString(),
        appVisible: false,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attentionPromise = waitForAttentionRequired(client1, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const attention = await attentionPromise;

      expect(attention.reason).toBe("finished");
      expect(attention.shouldNotify).toBe(true);
    }, 120000);

    test("does not notify when activity is stale beyond the presence threshold", async () => {
      client1 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "Stale Activity Test",
      });

      // User had agent focused but no activity beyond the presence threshold.
      const staleTime = new Date(Date.now() - PRESENCE_THRESHOLD_MS - 5_000).toISOString();
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: agent.id,
        lastActivityAt: staleTime,
        appVisible: true,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attentionPromise = waitForAttentionRequired(client1, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const attention = await attentionPromise;

      expect(attention.reason).toBe("finished");
      expect(attention.shouldNotify).toBe(false);
    }, 120000);

    test("notification when no heartbeat received (legacy/new client)", async () => {
      client1 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "No Heartbeat Test",
      });

      // Don't send any heartbeat - simulate legacy client

      const attentionPromise = waitForAttentionRequired(client1, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const attention = await attentionPromise;

      expect(attention.reason).toBe("finished");
      expect(attention.shouldNotify).toBe(false);
    }, 120000);
  });

  // ===========================================================================
  // TWO CLIENTS - SAME DEVICE TYPE (e.g., two browser tabs)
  // ===========================================================================

  describe("two web clients", () => {
    test("no notification when other web client is active on agent", async () => {
      client1 = await createClient();
      client2 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "Two Tabs Test",
      });

      // Client 1: not focused on agent
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: new Date().toISOString(),
        appVisible: false,
      });

      // Client 2: actively focused on agent
      client2.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: agent.id,
        lastActivityAt: new Date().toISOString(),
        appVisible: true,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attention1Promise = waitForAttentionRequired(client1, agent.id);
      const attention2Promise = waitForAttentionRequired(client2, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const [attention1, attention2] = await Promise.all([attention1Promise, attention2Promise]);

      // Neither should notify - user is actively watching on client2
      expect(attention1.shouldNotify).toBe(false);
      expect(attention2.shouldNotify).toBe(false);
    }, 120000);

    test("does not notify when both web clients are inactive", async () => {
      client1 = await createClient();
      client2 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "Both Inactive Test",
      });

      const staleTime = new Date(Date.now() - PRESENCE_THRESHOLD_MS - 5_000).toISOString();

      // Both clients stale
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: staleTime,
        appVisible: false,
      });

      client2.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: staleTime,
        appVisible: false,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attention1Promise = waitForAttentionRequired(client1, agent.id);
      const attention2Promise = waitForAttentionRequired(client2, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const [attention1, attention2] = await Promise.all([attention1Promise, attention2Promise]);

      // No stale client is selected for in-app attention.
      expect(attention1.shouldNotify).toBe(false);
      expect(attention2.shouldNotify).toBe(false);
    }, 120000);

    test("notifies only the present Electron-style web client when Firefox is stale", async () => {
      client1 = await createClient();
      client2 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "Stale Firefox Present Electron Test",
      });

      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: agent.id,
        lastActivityAt: new Date(Date.now() - PRESENCE_THRESHOLD_MS - 60_000).toISOString(),
        appVisible: false,
      });

      client2.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: new Date(Date.now() - 1_000).toISOString(),
        appVisible: false,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attention1Promise = waitForAttentionRequired(client1, agent.id);
      const attention2Promise = waitForAttentionRequired(client2, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const [attention1, attention2] = await Promise.all([attention1Promise, attention2Promise]);

      expect(attention1.shouldNotify).toBe(false);
      expect(attention2.shouldNotify).toBe(true);
    }, 120000);
  });

  // ===========================================================================
  // MULTIPLE DESKTOP WINDOWS
  // ===========================================================================

  describe("multiple desktop windows", () => {
    test("a second window receives the stream regardless of heartbeat focus", async () => {
      client1 = await createClient();
      client2 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "Second Window Stale Focus Stream Test",
      });

      client2.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: new Date(Date.now() - PRESENCE_THRESHOLD_MS - 60_000).toISOString(),
        appVisible: false,
        appVisibilityChangedAt: new Date(Date.now() - 120_000).toISOString(),
      });

      await new Promise((r) => setTimeout(r, 100));

      const secondWindowStream = waitForAssistantTimeline(client2, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      await expect(secondWindowStream).resolves.toMatch(/hello/i);
    }, 120000);

    test("no notification to either when user actively on agent (web)", async () => {
      client1 = await createClient();
      client2 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "Web Active Test",
      });

      // Web: actively focused
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: agent.id,
        lastActivityAt: new Date().toISOString(),
        appVisible: true,
      });

      // Second window: app in background
      client2.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: new Date(Date.now() - PRESENCE_THRESHOLD_MS - 60_000).toISOString(),
        appVisible: false,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attention1Promise = waitForAttentionRequired(client1, agent.id);
      const attention2Promise = waitForAttentionRequired(client2, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const [attention1, attention2] = await Promise.all([attention1Promise, attention2Promise]);

      // Neither should notify - user sees it on web
      expect(attention1.shouldNotify).toBe(false);
      expect(attention2.shouldNotify).toBe(false);
    }, 120000);

    test("no notification to either when user actively on agent in the second window", async () => {
      client1 = await createClient();
      client2 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "Second Window Active Test",
      });

      // Web: tab hidden, stale
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: new Date(Date.now() - PRESENCE_THRESHOLD_MS - 5_000).toISOString(),
        appVisible: false,
      });

      // Second window: actively focused on agent
      client2.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: agent.id,
        lastActivityAt: new Date().toISOString(),
        appVisible: true,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attention1Promise = waitForAttentionRequired(client1, agent.id);
      const attention2Promise = waitForAttentionRequired(client2, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const [attention1, attention2] = await Promise.all([attention1Promise, attention2Promise]);

      // Neither should notify - the user sees it in the second window.
      expect(attention1.shouldNotify).toBe(false);
      expect(attention2.shouldNotify).toBe(false);
    }, 120000);

    test("notify only the active window when the first window is stale", async () => {
      client1 = await createClient();
      client2 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "Web Stale Test",
      });

      // Web: stale (user walked away from computer)
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: agent.id, // was looking at agent
        lastActivityAt: new Date(Date.now() - PRESENCE_THRESHOLD_MS - 5_000).toISOString(),
        appVisible: true,
      });

      // Second window: present but not focused on the agent
      client2.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: new Date().toISOString(),
        appVisible: false,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attention1Promise = waitForAttentionRequired(client1, agent.id);
      const attention2Promise = waitForAttentionRequired(client2, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const [attention1, attention2] = await Promise.all([attention1Promise, attention2Promise]);

      expect(attention1.shouldNotify).toBe(false);
      expect(attention2.shouldNotify).toBe(true);
    }, 120000);

    test("notify web when user active on web but looking at different agent", async () => {
      client1 = await createClient();
      client2 = await createClient();

      const agent1 = await createAgent({ client: client1, title: "Agent 1" });

      const agent2 = await createAgent({ client: client1, title: "Agent 2" });

      // Web: active but looking at agent2
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: agent2.id,
        lastActivityAt: new Date().toISOString(),
        appVisible: true,
      });

      // Second window: not active
      client2.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: new Date(Date.now() - PRESENCE_THRESHOLD_MS - 60_000).toISOString(),
        appVisible: false,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attention1Promise = waitForAttentionRequired(client1, agent1.id);
      const attention2Promise = waitForAttentionRequired(client2, agent1.id);
      await client1.sendMessage(agent1.id, "Say 'hello' and nothing else");

      const [attention1, attention2] = await Promise.all([attention1Promise, attention2Promise]);

      // User is active on web, notify them there (they'll see it)
      expect(attention1.shouldNotify).toBe(true);
      // Don't also notify the second window.
      expect(attention2.shouldNotify).toBe(false);
    }, 120000);

    test("does not notify when both desktop windows are inactive", async () => {
      client1 = await createClient();
      client2 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "Both Inactive Test",
      });

      const staleTime = new Date(Date.now() - PRESENCE_THRESHOLD_MS - 5_000).toISOString();

      // First window: stale
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: staleTime,
        appVisible: false,
      });

      // Second window: also stale.
      client2.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: staleTime,
        appVisible: false,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attention1Promise = waitForAttentionRequired(client1, agent.id);
      const attention2Promise = waitForAttentionRequired(client2, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const [attention1, attention2] = await Promise.all([attention1Promise, attention2Promise]);

      expect(attention1.shouldNotify).toBe(false);
      expect(attention2.shouldNotify).toBe(false);
    }, 120000);
  });

  // ===========================================================================
  // EDGE CASES
  // ===========================================================================

  describe("edge cases", () => {
    test("does not notify when a secondary desktop client has no heartbeat", async () => {
      client1 = await createClient();
      client2 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "Second Window No Heartbeat Test",
      });

      // First window: stale.
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: agent.id,
        lastActivityAt: new Date(Date.now() - PRESENCE_THRESHOLD_MS - 5_000).toISOString(),
        appVisible: true,
      });

      // Second window never sent a heartbeat (new connection).

      await new Promise((r) => setTimeout(r, 100));

      const attention1Promise = waitForAttentionRequired(client1, agent.id);
      const attention2Promise = waitForAttentionRequired(client2, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const [attention1, attention2] = await Promise.all([attention1Promise, attention2Promise]);

      expect(attention1.shouldNotify).toBe(false);
      expect(attention2.shouldNotify).toBe(false);
    }, 120000);

    test("notification when app not visible but activity is recent", async () => {
      client1 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "Tab Switch Test",
      });

      // User just switched tabs but was active 10 seconds ago.
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null, // not focused - tab hidden
        lastActivityAt: new Date(Date.now() - 10_000).toISOString(), // 10s ago
        appVisible: false,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attentionPromise = waitForAttentionRequired(client1, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const attention = await attentionPromise;

      expect(attention.shouldNotify).toBe(true);
    }, 120000);

    test("notifies only the lower-index client when both have identical recent activity", async () => {
      client1 = await createClient();
      client2 = await createClient();

      const agent = await createAgent({
        client: client1,
        title: "Both Recent Activity Test",
      });

      const recentTime = new Date(Date.now() - 30_000).toISOString();

      // First window: hidden but recent activity.
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: recentTime,
        appVisible: false,
      });

      // Second window: connected, also recent activity.
      client2.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: recentTime,
        appVisible: false,
      });

      await new Promise((r) => setTimeout(r, 100));

      const attention1Promise = waitForAttentionRequired(client1, agent.id);
      const attention2Promise = waitForAttentionRequired(client2, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");

      const [attention1, attention2] = await Promise.all([attention1Promise, attention2Promise]);

      expect(attention1.shouldNotify).toBe(true);
      expect(attention2.shouldNotify).toBe(false);
    }, 120000);

    test("preserves sidebar attention state for completed agents", async () => {
      client1 = await createClient();
      const agent = await createAgent({ client: client1, title: "Completed Agent" });
      client1.sendHeartbeat({
        deviceType: "web",
        focusedAgentId: null,
        lastActivityAt: new Date().toISOString(),
        appVisible: true,
      });

      const attentionPromise = waitForAttentionRequired(client1, agent.id);
      await client1.sendMessage(agent.id, "Say 'hello' and nothing else");
      const attention = await attentionPromise;
      expect(attention.reason).toBe("finished");

      const snapshots = await client1.fetchAgents();
      let completed;
      for (const entry of snapshots.entries) {
        if (entry.agent.id === agent.id) {
          completed = entry.agent;
          break;
        }
      }
      expect(completed).toMatchObject({ requiresAttention: true, attentionReason: "finished" });
    }, 120000);
  });
});
