import type { JsonValue } from "@getluna/protocol/agent-types";
import { getActiveOrchestratorRoles, getRoleMetaById } from "./model";
import type { OrchestratorConfig, OrchestratorRoleMeta } from "./model";

/** What the daemon needs to give each worker only its own role's skills. */
export function buildRoleSkillsMetadata(
  config: OrchestratorConfig,
  customRoles: readonly OrchestratorRoleMeta[],
): JsonValue[] {
  const entries: JsonValue[] = [];
  for (const role of getActiveOrchestratorRoles(config, customRoles)) {
    if (!role.skills || role.skills.length === 0) continue;
    entries.push({
      role: getRoleMetaById(role.id, customRoles)?.name ?? role.id,
      skills: role.skills.map((skill) => ({ name: skill.name, instructions: skill.instructions })),
    });
  }
  return entries;
}
