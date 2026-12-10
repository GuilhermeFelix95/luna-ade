import { describe, expect, it } from "vitest";
import { buildRoleSkillsMetadata } from "./role-skills-metadata";
import type { OrchestratorConfig, OrchestratorRoleMeta } from "./model";

function config(
  roles: Record<string, { enabled: boolean; skills?: { name: string; instructions: string }[] }>,
): OrchestratorConfig {
  return {
    coordinator: { provider: "claude", modelId: null, effort: "medium" },
    roles: Object.fromEntries(
      Object.entries(roles).map(([id, role]) => [
        id,
        { id, provider: "claude", modelId: null, effort: "medium" as const, ...role },
      ]),
    ),
    approvePlanBeforeExecute: false,
    maxReviewCycles: 1,
  };
}

describe("buildRoleSkillsMetadata", () => {
  it("lists only enabled roles that have skills, by role name", () => {
    const metadata = buildRoleSkillsMetadata(
      config({
        executor: { enabled: true },
        qa: { enabled: true, skills: [{ name: "tdd", instructions: "Teste primeiro." }] },
        security: { enabled: false, skills: [{ name: "owasp", instructions: "x" }] },
      }),
      [],
    );
    expect(metadata).toEqual([
      { role: "Testador", skills: [{ name: "tdd", instructions: "Teste primeiro." }] },
    ]);
  });

  it("uses the name of a custom role", () => {
    const custom: OrchestratorRoleMeta = {
      id: "custom:a11y",
      name: "Acessibilidade",
      tag: "a11y",
      description: "",
      defaultEnabled: true,
      defaultEffort: "low",
      preferredTier: "fast",
      responsibility: "x",
      isCustom: true,
    };
    const metadata = buildRoleSkillsMetadata(
      config({ "custom:a11y": { enabled: true, skills: [{ name: "wcag", instructions: "y" }] } }),
      [custom],
    );
    expect(metadata).toEqual([
      { role: "Acessibilidade", skills: [{ name: "wcag", instructions: "y" }] },
    ]);
  });

  it("returns an empty list when no role has skills", () => {
    expect(buildRoleSkillsMetadata(config({ executor: { enabled: true } }), [])).toEqual([]);
  });
});
