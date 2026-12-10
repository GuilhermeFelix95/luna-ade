import { describe, expect, it } from "vitest";
import { LEGACY_ROLE_METAS, promoteLegacyRoles } from "./legacy-roles";
import { BUILTIN_ROLE_ORDER } from "./model";

const roleConfig = (id: string, enabled: boolean) => ({
  id,
  enabled,
  provider: "claude",
  modelId: null,
  effort: "medium" as const,
});

describe("legacy roles", () => {
  it("never overlaps the built-in roles", () => {
    for (const id of Object.keys(LEGACY_ROLE_METAS)) {
      expect(BUILTIN_ROLE_ORDER).not.toContain(id);
    }
  });

  it("promotes a legacy role only when a saved config had it enabled", () => {
    const promoted = promoteLegacyRoles(
      [{ performance: roleConfig("performance", true), devops: roleConfig("devops", false) }],
      [],
    );
    expect(promoted.map((role) => role.id)).toEqual(["performance"]);
    expect(promoted[0]).toMatchObject({ isCustom: true, name: "Performance" });
    expect(promoted[0]!.responsibility).toBe(LEGACY_ROLE_METAS.performance!.responsibility);
  });

  it("does not duplicate a role the user already has", () => {
    const existing = [{ ...LEGACY_ROLE_METAS.devops!, name: "Meu DevOps" }];
    const promoted = promoteLegacyRoles([{ devops: roleConfig("devops", true) }], existing);
    expect(promoted).toEqual([]);
  });

  it("ignores built-in and unknown ids", () => {
    const promoted = promoteLegacyRoles(
      [{ executor: roleConfig("executor", true), "custom:x": roleConfig("custom:x", true) }],
      [],
    );
    expect(promoted).toEqual([]);
  });
});
