import { z } from "zod";
import { ORCHESTRATOR_ROLES_META, type OrchestratorRoleMeta } from "./model";

const FENCE = /```luna-role\s*\n([\s\S]*?)```/;

const RoleDraftSchema = z.object({
  name: z.string().trim().min(1).max(40),
  tag: z.string().trim().min(1).max(20),
  description: z.string().trim().min(1).max(160),
  effort: z.enum(["low", "medium", "high"]),
  tier: z.enum(["fast", "balanced", "deep"]),
  prompt: z.string().trim().min(1).max(4000),
});

export type RoleDraft = z.infer<typeof RoleDraftSchema>;

/** Reads the role the agent proposed in a ```luna-role block; null when absent or invalid. */
export function extractRoleDraft(text: string): RoleDraft | null {
  const match = FENCE.exec(text);
  if (!match) return null;
  try {
    const parsed = RoleDraftSchema.safeParse(JSON.parse(match[1]!));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

export type AddDraftRoleResult =
  | { ok: true; roles: OrchestratorRoleMeta[] }
  | { ok: false; reason: string };

/** Appends the confirmed draft to the custom roles; a name already in use is refused. */
export function addDraftRole(
  draft: RoleDraft,
  customRoles: readonly OrchestratorRoleMeta[],
): AddDraftRoleResult {
  const taken = new Set(
    [...Object.values(ORCHESTRATOR_ROLES_META), ...customRoles].map((role) =>
      normalizeName(role.name),
    ),
  );
  if (taken.has(normalizeName(draft.name))) {
    return {
      ok: false,
      reason: `Já existe um papel chamado "${draft.name.trim()}". Escolha outro nome.`,
    };
  }
  const role: OrchestratorRoleMeta = {
    id: `custom:${Date.now().toString(36)}`,
    name: draft.name.trim(),
    tag: draft.tag,
    description: draft.description,
    defaultEnabled: true,
    defaultEffort: draft.effort,
    preferredTier: draft.tier,
    responsibility: draft.prompt,
    isCustom: true,
  };
  return { ok: true, roles: [...customRoles, role] };
}
