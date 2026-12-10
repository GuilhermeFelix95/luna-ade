import type { OrchestratorRoleSkill } from "./model";

/** The most skills the daemon puts in one worker's prompt. */
export const MAX_ROLE_SKILLS = 6;

export type AddRoleSkillResult =
  | { ok: true; skills: OrchestratorRoleSkill[] }
  | { ok: false; error: string };

export function addRoleSkill(
  skills: readonly OrchestratorRoleSkill[],
  draft: OrchestratorRoleSkill,
): AddRoleSkillResult {
  const name = draft.name.trim();
  const instructions = draft.instructions.trim();
  if (!name) return { ok: false, error: "Dê um nome à skill." };
  if (!instructions) return { ok: false, error: "Escreva as instruções da skill." };
  if (skills.some((skill) => skill.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, error: "Já existe uma skill com esse nome neste papel." };
  }
  if (skills.length >= MAX_ROLE_SKILLS) {
    return { ok: false, error: `Um papel aceita até ${MAX_ROLE_SKILLS} skills.` };
  }
  return { ok: true, skills: [...skills, { name, instructions }] };
}

export function removeRoleSkill(
  skills: readonly OrchestratorRoleSkill[],
  name: string,
): OrchestratorRoleSkill[] {
  return skills.filter((skill) => skill.name !== name);
}
