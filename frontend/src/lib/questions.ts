import type { Question } from '../../bindings/luna/internal/core';

export interface ParsedQuestionBlock {
  before: string;
  after: string;
  questions: Question[];
}

const blockPattern = /```luna-question\s*\n([\s\S]*?)```/;

export function parseQuestionBlock(text: string): ParsedQuestionBlock | null {
  const match = blockPattern.exec(text);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]) as {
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
