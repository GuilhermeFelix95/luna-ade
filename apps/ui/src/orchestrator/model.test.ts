import { describe, expect, it } from "vitest";
import type { ProviderSnapshotEntry } from "@getluna/protocol/agent-types";
import {
  BUILTIN_ROLE_ORDER,
  ORCHESTRATOR_ROLES_META,
  buildBuiltInOrchestratorPresets,
  buildDefaultOrchestratorConfig,
  buildOrchestratorSystemPrompt,
  getActiveOrchestratorRoles,
  resolveAvailableCliModels,
  type OrchestratorRoleMeta,
} from "./model";

const SNAPSHOT_FIXTURE: ProviderSnapshotEntry[] = [
  {
    provider: "claude",
    label: "Claude Code",
    enabled: true,
    status: "ready",
    models: [
      { provider: "claude", id: "claude-opus-4-6", label: "Opus 4.6", isSelectable: true },
      { provider: "claude", id: "claude-sonnet-4-6", label: "Sonnet 4.6", isSelectable: true },
      { provider: "claude", id: "claude-haiku-4-5", label: "Haiku 4.5", isSelectable: true },
    ],
    modes: [],
    defaultModeId: null,
  },
  {
    provider: "codex",
    label: "Codex",
    enabled: true,
    status: "ready",
    models: [{ provider: "codex", id: "gpt-5.4", label: "GPT-5.4", isSelectable: true }],
    modes: [],
    defaultModeId: null,
  },
  {
    provider: "disabled-cli",
    label: "Disabled",
    enabled: false,
    status: "unavailable",
    models: [{ provider: "disabled-cli", id: "x", label: "X", isSelectable: true }],
    modes: [],
    defaultModeId: null,
  },
];

describe("orchestrator model", () => {
  it("lists only enabled and available CLI models", () => {
    const models = resolveAvailableCliModels(SNAPSHOT_FIXTURE);
    expect(models.map((m) => `${m.provider}:${m.modelId}`)).toEqual([
      "claude:claude-opus-4-6",
      "claude:claude-sonnet-4-6",
      "claude:claude-haiku-4-5",
      "codex:gpt-5.4",
    ]);
  });

  it("picks fast/balanced/deep models by role tier", () => {
    const config = buildDefaultOrchestratorConfig(SNAPSHOT_FIXTURE);
    expect(config.roles.qa.modelId).toBe("claude-haiku-4-5");
    expect(config.roles.planner.modelId).toBe("claude-opus-4-6");
    expect(config.coordinator.modelId).toBe("claude-sonnet-4-6");
  });

  it("switches planning instruction when Planner role is disabled and includes custom prompts", () => {
    const customRole: OrchestratorRoleMeta = {
      id: "custom:seo",
      name: "SEO Auditor",
      tag: "seo",
      description: "Checks metadata and semantic tags",
      defaultEnabled: true,
      defaultEffort: "low",
      preferredTier: "fast",
      responsibility: "Audit HTML metadata.",
      isCustom: true,
    };
    const config = buildDefaultOrchestratorConfig(SNAPSHOT_FIXTURE, [customRole]);
    config.coordinator.customPrompt = "Responda sempre em português técnico.";
    config.roles.executor.customPrompt = "Não altere testes existentes.";

    const prompt = buildOrchestratorSystemPrompt(
      {
        ...config,
        roles: {
          ...config.roles,
          planner: { ...config.roles.planner, enabled: false },
        },
      },
      [customRole],
    );
    expect(prompt).toContain("Planejamento direto");
    expect(prompt).toContain("Responda sempre em português técnico.");
    expect(prompt).toContain("Não altere testes existentes.");
    expect(prompt).toContain("SEO Auditor");
  });

  it("requires workers to be titled with their role so the panel can follow them", () => {
    const prompt = buildOrchestratorSystemPrompt(buildDefaultOrchestratorConfig(SNAPSHOT_FIXTURE));
    expect(prompt).toContain("`<Nome do papel>: <etapa>`");
  });

  it("ships 10 built-in roles, each with input, output and a done criterion", () => {
    expect([...BUILTIN_ROLE_ORDER].sort()).toEqual(
      [
        "architect",
        "database",
        "debugger",
        "executor",
        "planner",
        "qa",
        "researcher",
        "reviewer",
        "security",
        "ui_designer",
      ].sort(),
    );
    for (const id of BUILTIN_ROLE_ORDER) {
      const { responsibility } = ORCHESTRATOR_ROLES_META[id];
      expect(responsibility).toContain("Recebe:");
      expect(responsibility).toContain("Devolve:");
      expect(responsibility).toContain("Pronto quando:");
    }
  });

  it("builds 6 built-in presets with expected active roles", () => {
    const presets = buildBuiltInOrchestratorPresets(SNAPSHOT_FIXTURE);
    expect(presets).toHaveLength(6);
    expect(getActiveOrchestratorRoles(presets[1].config).map((r) => r.id)).toEqual([
      "executor",
      "qa",
    ]);
    expect(getActiveOrchestratorRoles(presets[5].config)).toHaveLength(8);
  });
});
