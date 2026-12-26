import type { Question } from '../../../bindings/luna/internal/core';
import {
  hasQuestionFence,
  parsePlanSummaryBlock,
  parseQuestionBlock,
  stripStreamingPlanSummaryBlock,
  stripStreamingQuestionBlock,
} from '../questions.ts';

const SPECIAL_FENCES = ['```luna-plan-summary', '```luna-plan', '```luna-question'];
const STREAMING_PLAN_BODY = /```[ \t]*luna-plan-summary[ \t]*\r?\n([\s\S]*)$/i;
const STREAMING_QUESTION_BODY = /```[ \t]*(?:luna-plan|luna-question)[ \t]*\r?\n([\s\S]*)$/i;

export type MessageCard =
  | { kind: 'plan'; ready: true; plan: string; stage: 2 }
  | { kind: 'plan'; ready: false; plan: ''; stage: 0 | 1 | 2 }
  | { kind: 'question'; ready: true; questions: Question[]; stage: 1 }
  | { kind: 'question'; ready: false; questions: null; stage: 0 | 1 };

export interface MessageSegments {
  before: string;
  card: MessageCard | null;
  after: string;
}

/**
 * Hides a trailing partial opening fence (e.g. `` ` ``, `` ``` ``, `` ```luna- ``)
 * while streaming so raw fence syntax never flashes before turning into a card.
 */
export function maskIncompleteFence(text: string, streaming: boolean): string {
  if (!streaming || !text) return text;
  const nl = text.lastIndexOf('\n');
  const lineStart = nl + 1;
  const tail = text.slice(lineStart);
  if (!tail || tail[0] !== '`') return text;
  const lower = tail.trimEnd().toLowerCase();
  if (SPECIAL_FENCES.some((fence) => fence.startsWith(lower))) {
    return text.slice(0, lineStart).trimEnd();
  }
  return text;
}

/** Derives live micro-progress (0..2) from the partial plan content received so far. */
export function detectPlanStage(text: string): 0 | 1 | 2 {
  const match = STREAMING_PLAN_BODY.exec(text);
  if (!match) return 0;
  const body = match[1];
  const lines = body.split('\n').filter((l) => l.trim().length > 0).length;
  if (/^###?\s*(passos|steps|etapas)\b/im.test(body) || lines >= 9) return 2;
  if (/^###?\s*(decis[õo]es|decisions|arquitetura)\b/im.test(body) || lines >= 4) return 1;
  return 0;
}

/** Derives live micro-progress (0..1) from the partial question block received so far. */
export function detectQuestionStage(text: string): 0 | 1 {
  const match = STREAMING_QUESTION_BODY.exec(text);
  if (!match) return 0;
  const body = match[1];
  if (/"options"\s*:/i.test(body) || body.split('\n').length >= 4) return 1;
  return 0;
}

/**
 * Parses a message into ordered display segments without nested template logic.
 * Plan and question cards keep a stable `kind` between loading and ready states
 * so the UI can morph smoothly inside the same container without unmounting.
 */
export function parseMessageSegments(
  rawText: string,
  options: { allowQuestion: boolean; streaming: boolean },
): MessageSegments {
  const text = maskIncompleteFence(rawText, options.streaming);
  const lower = text.toLowerCase();

  if (options.allowQuestion && hasQuestionFence(text)) {
    const qBlock = parseQuestionBlock(text);
    if (qBlock) {
      return {
        before: qBlock.before,
        card: { kind: 'question', ready: true, questions: qBlock.questions, stage: 1 },
        after: qBlock.after,
      };
    }
    const streamQ = stripStreamingQuestionBlock(text);
    if (streamQ.streaming) {
      return {
        before: streamQ.before,
        card: {
          kind: 'question',
          ready: false,
          questions: null,
          stage: detectQuestionStage(text),
        },
        after: '',
      };
    }
  }

  if (lower.includes('luna-plan-summary')) {
    const planBlock = parsePlanSummaryBlock(text);
    if (planBlock) {
      return {
        before: planBlock.before,
        card: { kind: 'plan', ready: true, plan: planBlock.plan, stage: 2 },
        after: planBlock.after,
      };
    }
    const streamPlan = stripStreamingPlanSummaryBlock(text);
    if (streamPlan.streaming) {
      return {
        before: streamPlan.before,
        card: {
          kind: 'plan',
          ready: false,
          plan: '',
          stage: detectPlanStage(text),
        },
        after: '',
      };
    }
  }

  return { before: text, card: null, after: '' };
}
