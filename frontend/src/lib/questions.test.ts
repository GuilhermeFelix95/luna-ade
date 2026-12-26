import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  hasPlanCommand,
  hasQuestionFence,
  isPlanningTurn,
  parseQuestionBlock,
} from './questions.ts';

test('hasPlanCommand recognizes @luna-plan, /luna-plan and legacy alias', () => {
  assert.equal(hasPlanCommand('@luna-plan alinhar arquitetura'), true);
  assert.equal(hasPlanCommand('use /luna-plan antes de codar'), true);
  assert.equal(hasPlanCommand('@luna-question'), true);
  assert.equal(hasPlanCommand('/LUNA-QUESTION.'), true);
  assert.equal(hasPlanCommand('melhore o layout da sidebar'), false);
  assert.equal(hasPlanCommand('arquivo luna-plan.md'), false);
});

test('hasQuestionFence matches luna-plan and luna-question case-insensitively', () => {
  assert.equal(hasQuestionFence('```luna-plan\n{}\n```'), true);
  assert.equal(hasQuestionFence('```luna-question\n{}\n```'), true);
  assert.equal(hasQuestionFence('```LUNA-PLAN\n{}'), true);
  assert.equal(hasQuestionFence('```luna-plan-summary\n### Plano\n```'), false);
  assert.equal(hasQuestionFence('texto normal'), false);
});

test('isPlanningTurn allows questions only when toggle is on or last user message invoked command', () => {
  const normal = [
    { type: 'user', text: '@luna-plan primeira tarefa' },
    { type: 'message', text: 'ok' },
    { type: 'user', text: 'agora só explica esse arquivo' },
    {
      type: 'message',
      text: '```luna-plan\n{"questions":[{"question":"Q?","options":["A"]}]}\n```',
    },
  ];
  assert.equal(isPlanningTurn(normal, false), false);
  assert.equal(isPlanningTurn(normal, true), true);

  const commanded = [
    { type: 'user', text: 'oi' },
    { type: 'user', text: '/luna-plan planejar login' },
    {
      type: 'message',
      text: '```luna-question\n{"questions":[{"question":"Q?","options":["A"]}]}\n```',
    },
  ];
  assert.equal(isPlanningTurn(commanded, false), true);
  assert.ok(parseQuestionBlock(commanded[2].text));
});
