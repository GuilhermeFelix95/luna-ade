<script lang="ts">
  import type { Item, Question } from '../../../bindings/luna/internal/core';
  import { texts } from '../texts.ts';

  let { item, onanswer }: { item: Item; onanswer: (answers: string[]) => void } = $props();

  const questions = $derived<Question[]>(item.questions ?? []);
  const multiStep = $derived(questions.length > 1);

  let step = $state(0);
  // Selected option values per question (for single or multi-select).
  let picked = $state<Record<number, string[]>>({});
  // Free-form "Outro..." text per question.
  let other = $state<Record<number, string>>({});
  let submitted = $state(false);

  $effect(() => {
    if (step >= questions.length && questions.length > 0) step = questions.length - 1;
  });

  function parseOption(raw: string): { label: string; recommended: boolean } {
    const match = raw.match(/^\((Recomendado|Recommended)\)\s*/i);
    return match
      ? { label: raw.slice(match[0].length), recommended: true }
      : { label: raw, recommended: false };
  }

  function toggle(index: number, option: string, multi: boolean) {
    if (multi) {
      const current = picked[index] ?? [];
      picked[index] = current.includes(option)
        ? current.filter((o) => o !== option)
        : [...current, option];
    } else {
      picked[index] = [option];
      other[index] = '';
    }
  }

  function isPicked(index: number, option: string): boolean {
    return (picked[index] ?? []).includes(option);
  }

  function answerOf(index: number, q: Question): string {
    const custom = (other[index] ?? '').trim();
    const chosen = picked[index] ?? [];
    if (q.isMultiSelect) {
      return [...chosen, ...(custom ? [custom] : [])].join(', ');
    }
    return custom || chosen[0] || '';
  }

  const currentQuestion = $derived(questions[step]);
  const currentAnswered = $derived(!!currentQuestion && answerOf(step, currentQuestion).length > 0);
  const isLast = $derived(!multiStep || step >= questions.length - 1);
  const ready = $derived(
    questions.length > 0 && questions.every((q, i) => answerOf(i, q).length > 0),
  );

  const savedAnswers = $derived.by<string[] | null>(() => {
    if (!item.answer) return null;
    try {
      const parsed = JSON.parse(item.answer);
      return Array.isArray(parsed) ? parsed.map(String) : null;
    } catch {
      return null;
    }
  });

  function submit() {
    if (!ready || submitted) return;
    submitted = true;
    onanswer(questions.map((q, i) => answerOf(i, q)));
  }

  function next() {
    if (!currentAnswered || submitted) return;
    if (isLast) submit();
    else step += 1;
  }
</script>

<section class={{ pending: !item.resolved }} aria-label={texts.questionTitle}>
  <div class="head">
    <b>{texts.questionTitle}</b>
    {#if !item.resolved && multiStep}
      <span class="step-info muted">{step + 1} / {questions.length}</span>
    {/if}
  </div>

  {#if !item.resolved && multiStep}
    <div class="dots" aria-hidden="true">
      {#each questions as _, idx (idx)}
        <span
          class={{
            dot: true,
            current: idx === step,
            done: idx !== step && answerOf(idx, questions[idx]).length > 0,
          }}
        ></span>
      {/each}
    </div>
  {/if}

  {#if item.resolved}
    {#if savedAnswers && savedAnswers.length > 0}
      <ul class="summary">
        {#each questions as q, i (i)}
          <li>
            <span class="q-label">{i + 1}. {q.question}</span>
            <span class="q-ans">{savedAnswers[i] ?? ''}</span>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">{texts.questionCancelled}</p>
    {/if}
  {:else if currentQuestion}
    <div class="question">
      <p class="prompt">{step + 1}. {currentQuestion.question}</p>
      <div class="options">
        {#each currentQuestion.options ?? [] as raw, j (`${step}-${j}`)}
          <button
            type="button"
            class={{ option: true, active: isPicked(step, raw) }}
            aria-pressed={isPicked(step, raw)}
            onclick={() => toggle(step, raw, !!currentQuestion.isMultiSelect)}
          >
            <span
              class={{ mark: true, multi: !!currentQuestion.isMultiSelect }}
              aria-hidden="true"
            ></span>
            <span class="label">{parseOption(raw).label}</span>
            {#if parseOption(raw).recommended}
              <span class="badge">{texts.questionRecommended}</span>
            {/if}
          </button>
        {/each}
        <input
          type="text"
          class="other"
          placeholder={texts.questionOther}
          aria-label={`${texts.questionOther} (${step + 1})`}
          value={other[step] ?? ''}
          oninput={(e) => {
            const value = (e.currentTarget as HTMLInputElement).value;
            other[step] = value;
            if (!currentQuestion.isMultiSelect && value.trim()) picked[step] = [];
          }}
          onkeydown={(e) => {
            if (e.key === 'Enter' && !e.isComposing) {
              e.preventDefault();
              next();
            }
          }}
        />
      </div>
    </div>
    <div class="actions">
      {#if multiStep && step > 0}
        <button type="button" class="quiet" onclick={() => (step -= 1)}>Voltar</button>
      {/if}
      <button
        type="button"
        class="primary"
        disabled={submitted || (isLast ? !ready : !currentAnswered)}
        onclick={next}
      >
        {isLast ? texts.questionSend : 'Próxima'}
      </button>
    </div>
  {/if}
</section>

<style>
  section {
    border-radius: 12px;
    padding: 14px;
    background: var(--raise);
    animation: card-in var(--motion-spring);
  }
  .pending {
    background: color-mix(in srgb, var(--moon) 9%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--moon) 45%, transparent);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .step-info {
    font-size: 12px;
  }
  .dots {
    display: flex;
    gap: 5px;
    margin-top: 8px;
  }
  .dot {
    height: 4px;
    flex: 1;
    border-radius: 999px;
    background: var(--line);
  }
  .dot.done {
    background: color-mix(in srgb, var(--moon) 55%, transparent);
  }
  .dot.current {
    background: var(--moon);
  }
  .question {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 10px;
  }
  .prompt {
    margin: 0;
    font-weight: 500;
  }
  .options {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .option {
    display: flex;
    align-items: center;
    gap: 8px;
    text-align: left;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--raise);
    border: 1px solid var(--line);
    color: inherit;
    cursor: pointer;
  }
  .option:hover {
    border-color: color-mix(in srgb, var(--moon) 55%, var(--line));
  }
  .option.active {
    border-color: var(--moon);
    background: color-mix(in srgb, var(--moon) 14%, transparent);
  }
  .mark {
    width: 12px;
    height: 12px;
    border-radius: 999px;
    border: 1.5px solid var(--muted);
    flex-shrink: 0;
  }
  .mark.multi {
    border-radius: 3px;
  }
  .option.active .mark {
    border-color: var(--moon);
    background: var(--moon);
  }
  .label {
    flex: 1;
    min-width: 0;
  }
  .badge {
    font-size: 11px;
    padding: 2px 6px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--moon) 18%, transparent);
    color: var(--moon);
    white-space: nowrap;
  }
  .other {
    padding: 7px 10px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--surface, var(--raise));
    color: inherit;
    font: inherit;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 12px;
  }
  .summary {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .summary li {
    display: flex;
    gap: 8px;
    font-size: 13px;
    flex-wrap: wrap;
  }
  .q-label {
    color: var(--muted);
  }
  .q-ans {
    font-weight: 500;
  }
</style>
