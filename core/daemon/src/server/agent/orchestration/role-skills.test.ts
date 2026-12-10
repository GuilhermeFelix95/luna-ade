import { describe, expect, it } from "vitest";
import { ROLE_SKILLS_METADATA_KEY, resolveRoleSkillsPrompt } from "./role-skills.js";

const metadata = (roles: unknown) => ({ [ROLE_SKILLS_METADATA_KEY]: roles }) as never;

const ROLES = [
  {
    role: "Revisor de acessibilidade",
    skills: [
      { name: "wcag", instructions: "Cheque contraste e foco." },
      { name: "leitor-de-tela", instructions: "Valide rótulos acessíveis." },
    ],
  },
  { role: "Executor", skills: [] },
];

describe("resolveRoleSkillsPrompt", () => {
  it("returns the skills of the role named in the worker's title", () => {
    const prompt = resolveRoleSkillsPrompt({
      callerMetadata: metadata(ROLES),
      childTitle: "Revisor de acessibilidade: tela de provedores",
    });
    expect(prompt).toContain("## Skills deste papel");
    expect(prompt).toContain("### wcag");
    expect(prompt).toContain("Cheque contraste e foco.");
    expect(prompt).toContain("### leitor-de-tela");
  });

  it("matches the role name case-insensitively", () => {
    expect(
      resolveRoleSkillsPrompt({
        callerMetadata: metadata(ROLES),
        childTitle: "revisor de acessibilidade : x",
      }),
    ).toContain("### wcag");
  });

  it("gives nothing to a role without skills, an unknown role or an untitled worker", () => {
    for (const childTitle of ["Executor: etapa", "Outro papel: etapa", "sem papel", undefined]) {
      expect(resolveRoleSkillsPrompt({ callerMetadata: metadata(ROLES), childTitle })).toBeNull();
    }
  });

  it("gives nothing when the caller has no orchestration metadata or it is malformed", () => {
    expect(
      resolveRoleSkillsPrompt({ callerMetadata: undefined, childTitle: "Executor: x" }),
    ).toBeNull();
    expect(
      resolveRoleSkillsPrompt({
        callerMetadata: metadata("not an array"),
        childTitle: "Executor: x",
      }),
    ).toBeNull();
  });

  it("never gives one role the skills of another", () => {
    const prompt = resolveRoleSkillsPrompt({
      callerMetadata: metadata([
        ...ROLES,
        { role: "Segurança", skills: [{ name: "owasp", instructions: "Cheque injeção." }] },
      ]),
      childTitle: "Segurança: auditar diff",
    });
    expect(prompt).toContain("### owasp");
    expect(prompt).not.toContain("wcag");
  });

  it("caps the size of each skill and the number of skills", () => {
    const skills = Array.from({ length: 12 }, (_, index) => ({
      name: `s${index}`,
      instructions: "x".repeat(50_000),
    }));
    const prompt = resolveRoleSkillsPrompt({
      callerMetadata: metadata([{ role: "Grande", skills }]),
      childTitle: "Grande: etapa",
    })!;
    expect(prompt).toContain("### s5");
    expect(prompt).not.toContain("### s6");
    expect(prompt.length).toBeLessThan(6 * 20_100 + 2_000);
  });
});
