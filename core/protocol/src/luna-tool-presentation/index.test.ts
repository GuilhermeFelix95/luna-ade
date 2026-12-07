import { describe, expect, it } from "vitest";

import {
  legacyAgentNotificationToolCall,
  buildLunaToolDisplay,
  getLunaToolTargetAgentId,
  MAX_SUMMARY_CHARS,
  LUNA_TOOL_NAMES,
} from "./index.js";
import { buildToolCallDisplayModel } from "../tool-call-display.js";

function display(toolName: string, input: unknown, targetAgentTitle?: string) {
  return buildLunaToolDisplay({
    toolName,
    detail: { type: "unknown", input, output: null },
    ...(targetAgentTitle ? { targetAgentTitle } : {}),
  });
}

describe("Luna tool display", () => {
  it.each([
    [
      "send_agent_prompt",
      { agentId: "agt_1", prompt: "Fix the failing test" },
      "Send message",
      "Fix the failing test",
    ],
    ["create_agent", { title: "Reviewer", initialPrompt: "Review it" }, "Create agent", "Reviewer"],
    ["create_agent", { initialPrompt: "Review it" }, "Create agent", "Review it"],
    ["get_agent_status", { agentId: "agt_1" }, "Check agent", "agt_1"],
    ["update_agent", { agentId: "agt_1", name: "Renamed" }, "Update agent", "Renamed"],
    ["create_workspace", { path: "/tmp/repo/feature-x" }, "Create workspace", "feature-x"],
    ["create_workspace", { title: "Docs", branchName: "docs" }, "Create workspace", "Docs"],
    ["update_workspace", { title: "Payments" }, "Update workspace", "Payments"],
    [
      "update_workspace",
      { workspaceId: "wks_1", metadata: { issues: ["#42"] } },
      "Update workspace",
      "wks_1",
    ],
    ["send_terminal_keys", { terminalId: "t1", keys: "npm test" }, "Send keys", "npm test"],
    ["create_schedule", { prompt: "Check CI", cron: "0 9 * * 1" }, "Create schedule", "0 9 * * 1"],
    ["browser_navigate", { url: "https://luna.sh" }, "Navigate", "https://luna.sh"],
    [
      "browser_upload",
      { ref: "@e1", filePaths: ["/a.png", "/b.png"] },
      "Upload files",
      "/a.png +1",
    ],
    ["browser_resize", { width: 800, height: 600 }, "Resize browser", "800×600"],
  ])("presents %s with a fixed label and its context", (tool, input, label, summary) => {
    expect(display(`mcp__luna__${tool}`, input)).toEqual({ displayName: label, summary });
  });

  it("omits the summary when a call has no context", () => {
    expect(display("mcp__luna__list_agents", {})).toEqual({ displayName: "List agents" });
  });

  it("recognizes every Luna namespace format", () => {
    for (const name of ["mcp__luna__kill_agent", "luna.kill_agent", "luna_remote.kill_agent"]) {
      expect(display(name, { agentId: "agt_1" })?.displayName).toBe("Kill agent");
    }
  });

  it("returns null outside the Luna namespace, including speak", () => {
    expect(display("Bash", {})).toBeNull();
    expect(display("mcp__luna__speak", { text: "hi" })).toBeNull();
  });

  it("humanizes a Luna tool that has no catalog entry", () => {
    expect(display("mcp__luna__brand_new_tool", {})).toEqual({ displayName: "Brand new tool" });
  });

  it("prefers the known agent title over the agent ID", () => {
    expect(display("mcp__luna__cancel_agent", { agentId: "agt_1" }, "Reviewer")).toEqual({
      displayName: "Cancel agent",
      summary: "Reviewer",
    });
    expect(
      getLunaToolTargetAgentId("mcp__luna__cancel_agent", {
        type: "unknown",
        input: { agentId: "agt_1" },
        output: null,
      }),
    ).toBe("agt_1");
    expect(
      getLunaToolTargetAgentId("Bash", { type: "unknown", input: { agentId: "x" }, output: null }),
    ).toBeNull();
  });

  it("truncates a massive single-line prompt and collapses whitespace", () => {
    const prompt = `Line one\n\n   line two ${"x".repeat(1_000_000)}`;
    const summary = display("mcp__luna__send_agent_prompt", { agentId: "a", prompt })?.summary;
    expect(summary).toHaveLength(MAX_SUMMARY_CHARS);
    expect(summary?.startsWith("Line one line two xxx")).toBe(true);
    expect(summary?.endsWith("…")).toBe(true);
  });

  it("bounds the scan even when the prompt opens with a wall of whitespace", () => {
    const prompt = `${" ".repeat(10_000)}hidden`;
    const summary = display("mcp__luna__send_agent_prompt", { agentId: "a", prompt })?.summary;
    expect(summary).toBeUndefined();
  });

  it("keeps a short prompt intact", () => {
    expect(
      display("mcp__luna__send_agent_prompt", { agentId: "a", prompt: " hi\nthere " })?.summary,
    ).toBe("hi there");
  });

  it("catalogs tool names as lowercase leaf names", () => {
    for (const name of LUNA_TOOL_NAMES) {
      expect(name).toMatch(/^[a-z_]+$/);
    }
  });
});

describe("legacy agent notifications", () => {
  it.each([
    ["finished", "agent_finished", "Agent finished"],
    ["errored", "agent_errored", "Agent errored"],
    ["permission-required", "agent_needs_permission", "Agent needs permission"],
    ["closed", "agent_closed", "Agent closed"],
  ] as const)(
    "reads a %s notification as the plain tool call daemons now send",
    (event, name, label) => {
      const call = legacyAgentNotificationToolCall({
        event,
        sender: { id: "srv::agt_1", title: "QA messenger" },
        text: "Done.",
      });
      expect(call).toEqual({
        name,
        detail: { type: "plain_text", label: "QA messenger", text: "Done.", icon: "bot" },
      });
      expect(buildToolCallDisplayModel({ ...call!, status: "completed", error: null })).toEqual({
        displayName: label,
        summary: "QA messenger",
      });
    },
  );

  it("names the sender ID without a title and leaves peer messages alone", () => {
    expect(
      legacyAgentNotificationToolCall({ event: "closed", sender: { id: "srv::agt_1" }, text: "" })
        ?.detail,
    ).toMatchObject({ label: "srv::agt_1" });
    expect(
      legacyAgentNotificationToolCall({ event: "message", sender: { id: "a" }, text: "Hi" }),
    ).toBeNull();
  });
});
