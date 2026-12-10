import { describe, expect, it } from "vitest";
import { addDraftRole, extractRoleDraft, type RoleDraft } from "./role-draft";

const DRAFT: RoleDraft = {
  name: "Acessibilidade",
  tag: "a11y",
  description: "Revisa acessibilidade de telas React Native",
  effort: "medium",
  tier: "balanced",
  prompt:
    "Revisar acessibilidade. Recebe: telas. Devolve: achados com arquivo e linha. Pronto quando: cada tela foi checada.",
};

function fence(body: unknown): string {
  return `Aqui está o rascunho.\n\n\`\`\`luna-role\n${JSON.stringify(body)}\n\`\`\`\n`;
}

describe("extractRoleDraft", () => {
  it("reads a luna-role block from an assistant message", () => {
    expect(extractRoleDraft(fence(DRAFT))).toEqual(DRAFT);
  });

  it("returns null when there is no block, bad JSON or a missing field", () => {
    expect(extractRoleDraft("só texto")).toBeNull();
    expect(extractRoleDraft("```luna-role\n{nao e json\n```")).toBeNull();
    expect(extractRoleDraft(fence({ ...DRAFT, prompt: "" }))).toBeNull();
    expect(extractRoleDraft(fence({ ...DRAFT, effort: "enorme" }))).toBeNull();
  });
});

describe("addDraftRole", () => {
  it("adds a custom role, enabled by default, without touching the others", () => {
    const result = addDraftRole(DRAFT, []);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.roles).toHaveLength(1);
    expect(result.roles[0]).toMatchObject({
      name: "Acessibilidade",
      isCustom: true,
      defaultEffort: "medium",
      preferredTier: "balanced",
      responsibility: DRAFT.prompt,
    });
  });

  it("refuses a duplicate name, ignoring case and spaces, including built-in names", () => {
    const first = addDraftRole(DRAFT, []);
    if (!first.ok) throw new Error("expected ok");
    expect(addDraftRole({ ...DRAFT, name: "  acessibilidade " }, first.roles).ok).toBe(false);
    expect(addDraftRole({ ...DRAFT, name: "Executor" }, []).ok).toBe(false);
  });
});
