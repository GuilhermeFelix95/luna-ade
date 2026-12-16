import AsyncStorage from "@react-native-async-storage/async-storage";
import { z } from "zod";
import { readValidatedJson } from "@/storage/validated-storage";
import { promoteLegacyRoles } from "./legacy-roles";
import type {
  OrchestratorConfig,
  OrchestratorPreset,
  OrchestratorRoleConfig,
  OrchestratorRoleMeta,
} from "./model";

const CUSTOM_PRESETS_KEY = "luna.orchestrator.customPresets.v1";
const SELECTED_PRESET_KEY = "luna.orchestrator.selectedPreset.v1";
const CUSTOM_ROLES_KEY = "luna.orchestrator.customRoles.v1";
const SAVED_SESSIONS_KEY = "luna.orchestrator.savedSessions.v1";

export async function loadSelectedOrchestratorPreset(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(SELECTED_PRESET_KEY);
  } catch {
    return null;
  }
}

export async function saveSelectedOrchestratorPreset(id: string): Promise<void> {
  await AsyncStorage.setItem(SELECTED_PRESET_KEY, id);
}

const EffortSchema = z.enum(["low", "medium", "high"]);

const RoleConfigSchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean(),
  provider: z.string().min(1),
  modelId: z.string().nullable(),
  effort: EffortSchema,
  customPrompt: z.string().optional(),
  skills: z.array(z.object({ name: z.string().min(1), instructions: z.string() })).optional(),
});

const OrchestratorConfigSchema = z.object({
  coordinator: z.object({
    provider: z.string().min(1),
    modelId: z.string().nullable(),
    effort: EffortSchema,
    customPrompt: z.string().optional(),
  }),
  roles: z.record(z.string(), RoleConfigSchema),
  approvePlanBeforeExecute: z.boolean(),
  maxReviewCycles: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});

const CustomPresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  config: OrchestratorConfigSchema,
});

const CustomPresetsListSchema = z.array(CustomPresetSchema);

const CustomRoleMetaSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  tag: z.string().min(1),
  description: z.string().min(1),
  defaultEnabled: z.boolean(),
  defaultEffort: EffortSchema,
  preferredTier: z.enum(["fast", "balanced", "deep"]),
  responsibility: z.string().min(1),
});

const CustomRolesListSchema = z.array(CustomRoleMetaSchema);

const SavedSessionEntrySchema = z.object({
  agentId: z.string().min(1),
  config: OrchestratorConfigSchema,
  customRoles: CustomRolesListSchema.optional(),
});

const SavedSessionsMapSchema = z.record(z.string(), SavedSessionEntrySchema);

export interface SavedOrchestratorSession {
  agentId: string;
  config: OrchestratorConfig;
  customRoles: OrchestratorRoleMeta[];
}

function normalizeRoles(
  rawRoles: Record<string, z.infer<typeof RoleConfigSchema>>,
  fallback: OrchestratorConfig,
): Record<string, OrchestratorRoleConfig> {
  const normalized: Record<string, OrchestratorRoleConfig> = { ...fallback.roles };
  for (const [roleId, roleValue] of Object.entries(rawRoles)) {
    normalized[roleId] = roleValue;
  }
  return normalized;
}

export async function loadCustomOrchestratorPresets(
  fallbackConfig: OrchestratorConfig,
): Promise<OrchestratorPreset[]> {
  try {
    const data = await readValidatedJson(AsyncStorage, CUSTOM_PRESETS_KEY, CustomPresetsListSchema);
    if (!data) return [];
    return data.map((item) => ({
      id: item.id,
      name: item.name,
      description: item.description,
      builtIn: false,
      config: {
        ...item.config,
        roles: normalizeRoles(item.config.roles, fallbackConfig),
      },
    }));
  } catch {
    return [];
  }
}

export async function saveCustomOrchestratorPresets(
  presets: readonly OrchestratorPreset[],
): Promise<void> {
  const customOnly = presets
    .filter((preset) => !preset.builtIn)
    .map((preset) => ({
      id: preset.id,
      name: preset.name,
      description: preset.description,
      config: preset.config,
    }));
  await AsyncStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(customOnly));
}

export async function loadCustomOrchestratorRoles(): Promise<OrchestratorRoleMeta[]> {
  try {
    const data = await readValidatedJson(AsyncStorage, CUSTOM_ROLES_KEY, CustomRolesListSchema);
    const roles: OrchestratorRoleMeta[] = (data ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      tag: item.tag,
      description: item.description,
      defaultEnabled: item.defaultEnabled,
      defaultEffort: item.defaultEffort,
      preferredTier: item.preferredTier,
      responsibility: item.responsibility,
      isCustom: true,
    }));
    const presets = await readValidatedJson(
      AsyncStorage,
      CUSTOM_PRESETS_KEY,
      CustomPresetsListSchema,
    );
    const promoted = promoteLegacyRoles(
      (presets ?? []).map((preset) => preset.config.roles),
      roles,
    );
    return [...roles, ...promoted];
  } catch {
    return [];
  }
}

export async function saveCustomOrchestratorRoles(
  roles: readonly OrchestratorRoleMeta[],
): Promise<void> {
  const clean = roles.map((r) => ({
    id: r.id,
    name: r.name,
    tag: r.tag,
    description: r.description,
    defaultEnabled: r.defaultEnabled,
    defaultEffort: r.defaultEffort,
    preferredTier: r.preferredTier,
    responsibility: r.responsibility,
  }));
  await AsyncStorage.setItem(CUSTOM_ROLES_KEY, JSON.stringify(clean));
}

export async function saveOrchestratorSessionConfig(
  workspaceKey: string,
  input: SavedOrchestratorSession,
): Promise<void> {
  try {
    const current =
      (await readValidatedJson(AsyncStorage, SAVED_SESSIONS_KEY, SavedSessionsMapSchema)) ?? {};
    current[workspaceKey] = {
      agentId: input.agentId,
      config: input.config,
      customRoles: input.customRoles.map((r) => ({
        id: r.id,
        name: r.name,
        tag: r.tag,
        description: r.description,
        defaultEnabled: r.defaultEnabled,
        defaultEffort: r.defaultEffort,
        preferredTier: r.preferredTier,
        responsibility: r.responsibility,
      })),
    };
    current[`agent:${input.agentId}`] = current[workspaceKey];
    await AsyncStorage.setItem(SAVED_SESSIONS_KEY, JSON.stringify(current));
  } catch {
    // Best-effort persistence
  }
}

export async function loadOrchestratorSessionConfig(
  workspaceKey: string,
  agentId?: string | null,
): Promise<SavedOrchestratorSession | null> {
  try {
    const map = await readValidatedJson(AsyncStorage, SAVED_SESSIONS_KEY, SavedSessionsMapSchema);
    if (!map) return null;
    const entry = (agentId ? map[`agent:${agentId}`] : undefined) ?? map[workspaceKey];
    if (!entry) return null;
    const customRoles = (entry.customRoles ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      tag: item.tag,
      description: item.description,
      defaultEnabled: item.defaultEnabled,
      defaultEffort: item.defaultEffort,
      preferredTier: item.preferredTier,
      responsibility: item.responsibility,
      isCustom: true,
    }));
    return {
      agentId: entry.agentId,
      config: entry.config,
      customRoles: [...customRoles, ...promoteLegacyRoles([entry.config.roles], customRoles)],
    };
  } catch {
    return null;
  }
}
