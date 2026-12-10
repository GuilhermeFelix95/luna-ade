import { describe, expect, it } from "vitest";
import { MAX_ROLE_SKILLS, addRoleSkill, removeRoleSkill } from "./role-skill-list";

describe("addRoleSkill", () => {
  it("adds a trimmed skill", () => {
    expect(addRoleSkill([], { name: "  tdd ", instructions: " Teste primeiro. " })).toEqual({
      ok: true,
      skills: [{ name: "tdd", instructions: "Teste primeiro." }],
    });
  });

  it("requires a name and instructions", () => {
    expect(addRoleSkill([], { name: " ", instructions: "x" })).toEqual({
      ok: false,
      error: "Dê um nome à skill.",
    });
    expect(addRoleSkill([], { name: "x", instructions: "  " })).toEqual({
      ok: false,
      error: "Escreva as instruções da skill.",
    });
  });

  it("refuses a repeated name, ignoring case", () => {
    const skills = [{ name: "TDD", instructions: "a" }];
    expect(addRoleSkill(skills, { name: "tdd", instructions: "b" })).toEqual({
      ok: false,
      error: "Já existe uma skill com esse nome neste papel.",
    });
  });

  it("refuses more skills than the daemon delivers", () => {
    const skills = Array.from({ length: MAX_ROLE_SKILLS }, (_, i) => ({
      name: `s${i}`,
      instructions: "x",
    }));
    const result = addRoleSkill(skills, { name: "extra", instructions: "x" });
    expect(result.ok).toBe(false);
  });
});

describe("removeRoleSkill", () => {
  it("removes by name", () => {
    expect(
      removeRoleSkill(
        [
          { name: "a", instructions: "1" },
          { name: "b", instructions: "2" },
        ],
        "a",
      ),
    ).toEqual([{ name: "b", instructions: "2" }]);
  });
});
