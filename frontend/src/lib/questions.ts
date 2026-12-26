import type { Question } from '../../bindings/luna/internal/core';

export interface ParsedQuestionBlock {
  before: string;
  after: string;
  questions: Question[];
}

const blockPattern = /```[ \t]*(?:luna-plan|luna-question)[ \t]*\r?\n([\s\S]*?)```/i;
const streamingBlockPattern = /```[ \t]*(?:luna-plan|luna-question)(?:\s|$)[\s\S]*$/i;
const fencePattern = /```[ \t]*(?:luna-plan|luna-question)(?:\s|$)/i;
const planCommandPattern = /(?:^|[\s(])[@/](?:luna-plan|luna-question)(?=$|[\s.,:;!?)\]])/i;

export function hasQuestionFence(text: string): boolean {
  return fencePattern.test(text);
}

export function hasPlanCommand(text: string): boolean {
  return planCommandPattern.test(text);
}

export function isPlanningTurn(
  items: ReadonlyArray<{ type?: string; text?: string }>,
  questionOn: boolean,
): boolean {
  if (questionOn) return true;
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].type === 'user') {
      return hasPlanCommand(items[i].text ?? '');
    }
  }
  return false;
}

function normalizeQuestionJson(raw: string): string {
  return raw.trim().replace(/,\s*([}\]])/g, '$1');
}

export function stripStreamingQuestionBlock(text: string): { before: string; streaming: boolean } {
  const match = streamingBlockPattern.exec(text);
  if (!match) return { before: text, streaming: false };
  return { before: text.slice(0, match.index).trim(), streaming: true };
}

export interface ParsedPlanSummary {
  before: string;
  plan: string;
  after: string;
}

const planSummaryPattern = /```[ \t]*luna-plan-summary[ \t]*\r?\n([\s\S]*?)```/i;
const streamingPlanSummaryPattern = /```[ \t]*luna-plan-summary(?:\s|$)[\s\S]*$/i;

export function stripStreamingPlanSummaryBlock(text: string): {
  before: string;
  streaming: boolean;
} {
  const match = streamingPlanSummaryPattern.exec(text);
  if (!match) return { before: text, streaming: false };
  return { before: text.slice(0, match.index).trim(), streaming: true };
}

export function parsePlanSummaryBlock(text: string): ParsedPlanSummary | null {
  const match = planSummaryPattern.exec(text);
  if (!match) return null;
  const plan = match[1].trim();
  if (!plan) return null;
  return {
    before: text.slice(0, match.index).trim(),
    plan,
    after: text.slice(match.index + match[0].length).trim(),
  };
}

export function parseQuestionBlock(text: string): ParsedQuestionBlock | null {
  const match = blockPattern.exec(text);
  if (!match) return null;
  try {
    const parsed = JSON.parse(normalizeQuestionJson(match[1])) as {
      questions?: Array<{
        question?: unknown;
        options?: unknown;
        isMultiSelect?: unknown;
        is_multi_select?: unknown;
      }>;
    };
    if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) return null;
    const questions: Question[] = [];
    for (const raw of parsed.questions) {
      if (typeof raw?.question !== 'string' || !Array.isArray(raw.options)) return null;
      questions.push({
        question: raw.question,
        options: raw.options.map(String),
        isMultiSelect: Boolean(raw.isMultiSelect ?? raw.is_multi_select),
      });
    }
    return {
      before: text.slice(0, match.index).trim(),
      after: text.slice(match.index + match[0].length).trim(),
      questions,
    };
  } catch {
    return null;
  }
}

export function formatQuestionReply(answers: string[]): string {
  return answers.map((ans, i) => `${i + 1}. ${ans}`).join('\n');
}
