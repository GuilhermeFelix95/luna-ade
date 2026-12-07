import { z } from "zod";

const TCP_PORT_RANGE_PATTERN = /^(\d{1,5})-(\d{1,5})$/;

export const LunaServicePortAllocationSchema = z
  .object({
    range: z.string().trim().regex(TCP_PORT_RANGE_PATTERN).optional(),
    portScript: z.string().trim().min(1).optional(),
  })
  .refine(
    (value) => value.range !== undefined || value.portScript !== undefined,
    "Expected range or portScript",
  )
  .refine((value) => {
    if (!value.range) return true;
    const match = TCP_PORT_RANGE_PATTERN.exec(value.range);
    if (!match) return false;
    const start = Number(match[1]);
    const end = Number(match[2]);
    return start >= 1 && end <= 65_535 && start <= end;
  }, "Expected an inclusive TCP port range from 1-65535");

export function normalizeLifecycleCommands(commands: unknown): string[] {
  if (typeof commands === "string") {
    return commands.trim().length > 0 ? [commands] : [];
  }
  if (!Array.isArray(commands)) {
    return [];
  }
  return commands.filter((command): command is string => {
    return typeof command === "string" && command.trim().length > 0;
  });
}

export const LunaLifecycleCommandRawSchema = z.union([z.string(), z.array(z.string())]);

export const LunaScriptEntryRawSchema = z
  .object({
    type: z.unknown().optional(),
    command: z.unknown().optional(),
    port: z.unknown().optional(),
  })
  .passthrough();

export const LunaWorktreeConfigRawSchema = z
  .object({
    setup: LunaLifecycleCommandRawSchema.optional(),
    teardown: LunaLifecycleCommandRawSchema.optional(),
    // Checked by WorktreeConfigSchema, where an invalid value falls back to the default, so it
    // never stops luna.json from being edited or sent to the app.
    teardownTimeoutMs: z.unknown().optional(),
    terminals: z.unknown().optional(),
    servicePorts: LunaServicePortAllocationSchema.optional(),
  })
  .passthrough();

export const LunaMetadataGenerationEntrySchema = z
  .object({
    instructions: z.string().optional(),
  })
  .passthrough()
  .catch({});

export const LunaMetadataGenerationSchema = z
  .object({
    title: LunaMetadataGenerationEntrySchema.optional(),
    branchName: LunaMetadataGenerationEntrySchema.optional(),
    commitMessage: LunaMetadataGenerationEntrySchema.optional(),
    pullRequest: LunaMetadataGenerationEntrySchema.optional(),
  })
  // COMPAT(projectMetadataAgentTitle): `agentTitle` project metadata prompts were removed
  // in v0.1.96; keep legacy luna.json parseable until 2026-12-16.
  .passthrough()
  .catch({});

export const LunaConfigRawSchema = z
  .object({
    worktree: LunaWorktreeConfigRawSchema.optional(),
    scripts: z.record(z.string(), LunaScriptEntryRawSchema).optional(),
    metadataGeneration: LunaMetadataGenerationSchema.optional(),
  })
  .passthrough();

// Node timers can't wait longer than this; a longer delay fires at once.
const MAX_TIMER_DELAY_MS = 2_147_483_647;

export const WorktreeConfigSchema = LunaWorktreeConfigRawSchema.extend({
  setup: z.unknown().optional().transform(normalizeLifecycleCommands),
  teardown: z.unknown().optional().transform(normalizeLifecycleCommands),
  // Its own catch, so an invalid limit doesn't drop the commands with the rest of the worktree.
  teardownTimeoutMs: z
    .number()
    .int()
    .positive()
    .max(MAX_TIMER_DELAY_MS)
    .optional()
    .catch(undefined),
})
  .passthrough()
  .catch({ setup: [], teardown: [] });

export const ScriptEntrySchema = LunaScriptEntryRawSchema.catch({});

export const LunaConfigSchema = LunaConfigRawSchema.extend({
  worktree: WorktreeConfigSchema.optional(),
  scripts: z.record(z.string(), ScriptEntrySchema).optional().catch({}),
  metadataGeneration: LunaMetadataGenerationSchema.optional(),
})
  .passthrough()
  .catch({});

export const LunaConfigRevisionSchema = z.object({
  mtimeMs: z.number(),
  size: z.number(),
});

export const ProjectConfigRpcErrorSchema = z.discriminatedUnion("code", [
  z.object({ code: z.literal("project_not_found") }),
  z.object({ code: z.literal("invalid_project_config") }),
  z.object({
    code: z.literal("stale_project_config"),
    currentRevision: LunaConfigRevisionSchema.nullable(),
  }),
  z.object({ code: z.literal("write_failed") }),
]);

export type LunaScriptEntryRaw = z.infer<typeof LunaScriptEntryRawSchema>;
export type LunaMetadataGenerationEntry = z.infer<typeof LunaMetadataGenerationEntrySchema>;
export type LunaMetadataGeneration = z.infer<typeof LunaMetadataGenerationSchema>;
export type LunaServicePortAllocation = z.infer<typeof LunaServicePortAllocationSchema>;
export type LunaConfigRaw = z.infer<typeof LunaConfigRawSchema>;
export type LunaConfig = z.infer<typeof LunaConfigSchema>;
export type LunaConfigRevision = z.infer<typeof LunaConfigRevisionSchema>;
export type ProjectConfigRpcError = z.infer<typeof ProjectConfigRpcErrorSchema>;
