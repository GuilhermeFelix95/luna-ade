import { describe, expect, it } from "vitest";

import { getLunaToolLeafName, isLunaToolName } from "@getluna/protocol/tool-name-normalization";

describe("isLunaToolName", () => {
  it("detects Claude Code format", () => {
    expect(isLunaToolName("mcp__luna__create_agent")).toBe(true);
    expect(isLunaToolName("mcp__luna__list_agents")).toBe(true);
  });

  it("detects luna_voice variant", () => {
    expect(isLunaToolName("mcp__luna_voice__create_agent")).toBe(true);
    expect(isLunaToolName("luna_voice.create_agent")).toBe(true);
  });

  it("excludes speak tools", () => {
    expect(isLunaToolName("mcp__luna_voice__speak")).toBe(false);
    expect(isLunaToolName("mcp__luna__speak")).toBe(false);
    expect(isLunaToolName("luna.speak")).toBe(false);
  });

  it("detects Codex dot format", () => {
    expect(isLunaToolName("luna.create_agent")).toBe(true);
  });

  it("rejects non-luna tools", () => {
    expect(isLunaToolName("Bash")).toBe(false);
    expect(isLunaToolName("Read")).toBe(false);
    expect(isLunaToolName("mcp__other_server__some_tool")).toBe(false);
  });
});

describe("getLunaToolLeafName", () => {
  it("extracts leaf from Claude Code format", () => {
    expect(getLunaToolLeafName("mcp__luna__create_agent")).toBe("create_agent");
  });

  it("extracts leaf from Codex format", () => {
    expect(getLunaToolLeafName("luna.create_agent")).toBe("create_agent");
    expect(getLunaToolLeafName("luna.list_agents")).toBe("list_agents");
  });

  it("returns null for non-luna tools", () => {
    expect(getLunaToolLeafName("Bash")).toBeNull();
  });
});
