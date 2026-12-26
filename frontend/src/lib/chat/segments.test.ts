import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  detectPlanStage,
  detectQuestionStage,
  maskIncompleteFence,
  parseMessageSegments,
} from './segments.ts';

test('maskIncompleteFence hides partial special fences while streaming', () => {
  assert.equal(maskIncompleteFence('Olá\n```luna-pl', true), 'Olá');
  assert.equal(maskIncompleteFence('Olá\n```', true), 'Olá');
  assert.equal(maskIncompleteFence('Olá\n```ts\nconst a = 1', true), 'Olá\n```ts\nconst a = 1');
  assert.equal(maskIncompleteFence('Olá\n```luna-pl', false), 'Olá\n```luna-pl');
});

test('detectPlanStage advances through objective, decisions and steps', () => {
  assert.equal(detectPlanStage('```luna-plan-summary\n### Objetivo\nRefatorar'), 0);
  assert.equal(
    detectPlanStage('```luna-plan-summary\n### Objetivo\nRefatorar\n### Decisões\n- A'),
    1,
  );
  assert.equal(
    detectPlanStage(
      '```luna-plan-summary\n### Objetivo\nRefatorar\n### Decisões\n- A\n### Passos\n1. X',
    ),
    2,
  );
});

test('detectQuestionStage detects when options start arriving', () => {
  assert.equal(detectQuestionStage('```luna-plan\n{"questions":[{"question":"A?"'), 0);
  assert.equal(
    detectQuestionStage('```luna-plan\n{"questions":[{"question":"A?","options":["1"]}'),
    1,
  );
});

test('parseMessageSegments keeps stable plan card kind from loading to ready', () => {
  const loading = parseMessageSegments(
    'Vou planejar:\n\n```luna-plan-summary\n### Objetivo\nMelhorar chat',
    { allowQuestion: true, streaming: true },
  );
  assert.equal(loading.before, 'Vou planejar:');
  assert.deepEqual(loading.card, { kind: 'plan', ready: false, plan: '', stage: 0 });

  const ready = parseMessageSegments(
    'Vou planejar:\n\n```luna-plan-summary\n### Objetivo\nMelhorar chat\n```\n\nComeçando.',
    { allowQuestion: true, streaming: false },
  );
  assert.equal(ready.before, 'Vou planejar:');
  assert.equal(ready.after, 'Começando.');
  assert.equal(ready.card?.kind, 'plan');
  assert.equal(ready.card?.ready, true);
});

test('parseMessageSegments ignores question blocks when allowQuestion is false', () => {
  const text = '```luna-plan\n{"questions":[{"question":"Q?","options":["A"]}]}\n```';
  const blocked = parseMessageSegments(text, { allowQuestion: false, streaming: false });
  assert.equal(blocked.card, null);
  assert.equal(blocked.before, text);

  const allowed = parseMessageSegments(text, { allowQuestion: true, streaming: false });
  assert.equal(allowed.card?.kind, 'question');
  assert.equal(allowed.card?.ready, true);
});
