<script lang="ts">
  import type { Item, Question } from '../../../bindings/luna/internal/core';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';

  let { item, onanswer }: { item: Item; onanswer: (answers: string[]) => void } = $props();

  const questions = $derived<Question[]>(item.questions ?? []);
  const multiStep = $derived(questions.length > 1);

  let step = $state(0);
  // Selected option values per question (for single or multi-select).
  let picked = $state<Record<number, string[]>>({});
  // Free-form "Outro..." text per question.
  let other = $state<Record<number, string>>({});
  let submitted = $state(false);
  let collapsed = $state(false);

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

<section class={{ pending: !item.resolved, collapsed }} aria-label={texts.questionTitle}>
  <div class="head">
    <b>{texts.questionTitle}</b>
    {#if collapsed && !item.resolved && currentQuestion}
      <span class="peek muted" title={currentQuestion.question}>{currentQuestion.question}</span>
    {/if}
    <div class="head-right">
      {#if !item.resolved && multiStep}
        <span class="step-info muted">{step + 1} / {questions.length}</span>
      {/if}
      <button
        type="button"
        class="quiet icon toggle"
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Expandir perguntas' : 'Recolher perguntas'}
        title={collapsed ? 'Expandir perguntas' : 'Recolher perguntas'}
        onclick={() => (collapsed = !collapsed)}
      >
        <Icon name={collapsed ? 'up' : 'down'} />
      </button>
    </div>
  </div>

  {#if !collapsed}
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
  {/if}
</section>

<style>
  section {
    border-radius: 10px;
    padding: 8px 10px;
    background: var(--raise);
    font-size: 12.5px;
    animation: card-in var(--motion-spring);
  }
  section.collapsed {
    padding: 6px 10px;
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
    min-height: 22px;
  }
  .head b {
    font-size: 12px;
    flex: none;
  }
  .peek {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
  }
  .head-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }
  .toggle {
    width: 22px;
    min-height: 22px;
    padding: 0;
  }
  .toggle :global(svg) {
    width: 14px;
    height: 14px;
  }
  .step-info {
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .dots {
    display: flex;
    gap: 4px;
    margin-top: 5px;
  }
  .dot {
    height: 3px;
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
    gap: 5px;
    margin-top: 6px;
  }
  .prompt {
    margin: 0;
    font-size: 12.5px;
    font-weight: 500;
    line-height: 1.35;
  }
  .options {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .option {
    display: flex;
    align-items: center;
    gap: 7px;
    min-height: 26px;
    text-align: left;
    padding: 4px 8px;
    font-size: 12.5px;
    line-height: 1.3;
    border-radius: 7px;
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
    width: 10px;
    height: 10px;
    border-radius: 999px;
    border: 1.5px solid var(--muted);
    flex-shrink: 0;
  }
  .mark.multi {
    border-radius: 2.5px;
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
    font-size: 10px;
    padding: 1px 5px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--moon) 18%, transparent);
    color: var(--moon);
    white-space: nowrap;
  }
  .other {
    padding: 4px 8px;
    font-size: 12px;
    min-height: 26px;
    border-radius: 7px;
    border: 1px solid var(--line);
    background: var(--surface, var(--raise));
    color: inherit;
    font-family: inherit;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
    margin-top: 7px;
  }
  .actions button {
    min-height: 26px;
    padding: 0 10px;
    font-size: 12px;
  }
  .summary {
    list-style: none;
    margin: 5px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .summary li {
    display: flex;
    gap: 6px;
    font-size: 12px;
    flex-wrap: wrap;
  }
  .q-label {
    color: var(--muted);
  }
  .q-ans {
    font-weight: 500;
  }
</style>
