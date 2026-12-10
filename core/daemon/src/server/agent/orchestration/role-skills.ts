import { ORCHESTRATION_ROLE_SKILLS_METADATA_KEY as ROLE_SKILLS_METADATA_KEY } from "@getluna/protocol/agent-labels";
import { z } from "zod";

export { ROLE_SKILLS_METADATA_KEY };

const MAX_SKILLS_PER_ROLE = 6;
const MAX_SKILL_CHARS = 20_000;

const RoleSkillsSchema = z.array(
  z.object({
    role: z.string(),
    skills: z.array(z.object({ name: z.string().min(1), instructions: z.string() })),
  }),
);

/** Workers are tied to a role by title, "<Role name>: <task>", the same rule the panel uses. */
function roleNameOf(title: string | undefined): string | null {
  if (!title) return null;
  const separator = title.indexOf(":");
  return separator < 0 ? null : title.slice(0, separator).trim().toLowerCase();
}

/**
 * The skills of the role a new worker was created for, as a block of its system prompt. Only that
 * worker gets them: they never pass through the orchestrator's own context.
 */
export function resolveRoleSkillsPrompt(input: {
  callerMetadata: Record<string, unknown> | undefined;
  childTitle: string | undefined;
}): string | null {
  const roleName = roleNameOf(input.childTitle);
  if (!roleName) return null;
  const parsed = RoleSkillsSchema.safeParse(input.callerMetadata?.[ROLE_SKILLS_METADATA_KEY]);
  if (!parsed.success) return null;
  const role = parsed.data.find((entry) => entry.role.trim().toLowerCase() === roleName);
  if (!role || role.skills.length === 0) return null;
  const blocks = role.skills
    .slice(0, MAX_SKILLS_PER_ROLE)
    .map((skill) => `### ${skill.name}\n${skill.instructions.slice(0, MAX_SKILL_CHARS)}`);
  return ["## Skills deste papel", ...blocks].join("\n\n");
}
