import type { z } from "zod";
import type { BuiltInToolGroup, DaemonPermission } from "@getluna/protocol/messages";
import type { ProviderLunaToolsPolicy } from "@getluna/protocol/provider-config";

export type LunaToolGroup = BuiltInToolGroup | "voice" | "plugin";
export type LunaToolScope = "agent" | "top-level" | "both";

export class LunaToolInputError extends Error {
  readonly status = 400;

  constructor(
    message: string,
    readonly issues?: z.ZodError["issues"],
  ) {
    super(message);
    this.name = "LunaToolInputError";
  }
}

export interface LunaToolExecutionContext {
  signal?: AbortSignal;
  sendUpdate?: (update: LunaToolResult) => void;
}

export interface LunaToolResult {
  content: Array<{ type: string; text?: string; [key: string]: unknown }>;
  structuredContent?: unknown;
  isError?: boolean;
}

export interface LunaToolConfig {
  title?: string;
  description?: string;
  inputSchema?: z.ZodRawShape | z.ZodType;
  outputSchema?: z.ZodRawShape;
}

export interface LunaToolDefinition extends LunaToolConfig {
  name: string;
  description: string;
  group: LunaToolGroup;
  scope: LunaToolScope;
  permission: DaemonPermission;
  handler: (input: unknown, context: LunaToolExecutionContext) => Promise<LunaToolResult>;
}

export interface LunaToolCatalog {
  tools: ReadonlyMap<string, LunaToolDefinition>;
  getTool(name: string): LunaToolDefinition | undefined;
  executeTool(
    name: string,
    input: unknown,
    context?: LunaToolExecutionContext,
  ): Promise<LunaToolResult>;
}

export interface LunaToolRuntimeContext {
  callerAgentId?: string;
  lunaToolPolicy?: ProviderLunaToolsPolicy;
  enableVoiceTools?: boolean;
  voiceOnly?: boolean;
}

export type LunaToolCatalogFactory = (
  context: LunaToolRuntimeContext,
) => LunaToolCatalog | Promise<LunaToolCatalog>;
