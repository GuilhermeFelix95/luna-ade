import type { ToolCallDetail } from "../agent-types.js";
import { getLunaToolLeafName, isLunaToolName } from "../tool-name-normalization.js";
import { getLunaToolEntry, LUNA_TOOL_CATALOG, type LunaToolName } from "./catalog.js";
import { toSummaryText } from "./summary-text.js";

export { legacyAgentNotificationToolCall } from "./agent-message.js";
export {
  buildLunaToolDetailSections,
  type LunaToolDetailField,
  type LunaToolDetailSection,
} from "./detail-sections.js";
export { MAX_SUMMARY_CHARS } from "./summary-text.js";
export type { LunaToolName };

export interface LunaToolDisplayInput {
  toolName: string;
  detail: ToolCallDetail;
  /** Title of the agent named by the call's `agentId`, when the caller knows it. */
  targetAgentTitle?: string;
}

export interface LunaToolDisplay {
  displayName: string;
  summary?: string;
}

export const LUNA_TOOL_NAMES = Object.keys(LUNA_TOOL_CATALOG) as readonly LunaToolName[];

/** Returns null for tools outside the Luna namespace. */
export function buildLunaToolDisplay(input: LunaToolDisplayInput): LunaToolDisplay | null {
  // Canonical details own internal lifecycle rows such as worktree setup.
  if (input.detail.type !== "unknown") return null;
  const leafName = lunaLeafName(input.toolName);
  if (!leafName) return null;
  const entry = getLunaToolEntry(leafName);
  if (!entry) return { displayName: humanizeLeafName(leafName) };

  const toolInput = readToolInput(input.detail);
  const targetAgent = input.targetAgentTitle ?? readString(toolInput.agentId);
  const summary = formatContext(entry.context?.(toolInput, targetAgent));
  return { displayName: entry.label, ...(summary ? { summary } : {}) };
}

/** A semantic action label for summaries, sharing the tool presentation catalog. */
export function getLunaToolActionLabel(toolName: string): string | null {
  const leafName = lunaLeafName(toolName);
  if (!leafName) return null;
  return getLunaToolEntry(leafName)?.completedLabel ?? humanizeLeafName(leafName);
}

/** The agent a Luna call acts on, so callers can resolve its title. */
export function getLunaToolTargetAgentId(
  toolName: string,
  detail: ToolCallDetail | undefined,
): string | null {
  if (!detail || !lunaLeafName(toolName)) return null;
  return readString(readToolInput(detail).agentId) ?? null;
}

function lunaLeafName(toolName: string): string | null {
  if (isLunaToolName(toolName)) return getLunaToolLeafName(toolName);
  const normalized = toolName.trim().toLowerCase();
  return normalized.startsWith("luna_") && !normalized.startsWith("luna__")
    ? normalized.slice("luna_".length)
    : null;
}

function readToolInput(detail: ToolCallDetail): Readonly<Record<string, unknown>> {
  if (detail.type !== "unknown") return {};
  const value = detail.input;
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function formatContext(value: unknown): string | undefined {
  if (typeof value === "string") return toSummaryText(value);
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    const [first, ...rest] = value;
    const head = typeof first === "string" ? toSummaryText(first) : undefined;
    if (!head) return undefined;
    return rest.length > 0 ? `${head} +${rest.length}` : head;
  }
  return undefined;
}

function humanizeLeafName(leafName: string): string {
  const sentence = leafName
    .replace(/[._-]+/g, " ")
    .trim()
    .toLowerCase();
  return `${sentence[0]?.toUpperCase() ?? ""}${sentence.slice(1)}`;
}
