<script lang="ts">
  import type { Item, Question } from '../../../bindings/luna/internal/core';
  import { texts } from '../texts.ts';

  let { item, onanswer }: { item: Item; onanswer: (answers: string[]) => void } = $props();

  const questions = $derived<Question[]>(item.questions ?? []);

  // Selected option indexes per question (for single or multi-select).
  let picked = $state<Record<number, string[]>>({});
  // Free-form "Outro..." text per question.
  let other = $state<Record<number, string>>({});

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
    if (!ready) return;
    onanswer(questions.map((q, i) => answerOf(i, q)));
  }
</script>

<section class={{ pending: !item.resolved }} aria-label={texts.questionTitle}>
  <b>{texts.questionTitle}</b>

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
  {:else}
    <div class="list">
      {#each questions as q, i (i)}
        <div class="question">
          <p class="prompt">{i + 1}. {q.question}</p>
          <div class="options">
            {#each q.options ?? [] as raw, j (`${i}-${j}`)}
              <button
                type="button"
                class={{ option: true, active: isPicked(i, raw) }}
                aria-pressed={isPicked(i, raw)}
                onclick={() => toggle(i, raw, !!q.isMultiSelect)}
              >
                <span class={{ mark: true, multi: !!q.isMultiSelect }} aria-hidden="true"></span>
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
              aria-label={`${texts.questionOther} (${i + 1})`}
              value={other[i] ?? ''}
              oninput={(e) => {
                const value = (e.currentTarget as HTMLInputElement).value;
                other[i] = value;
                if (!q.isMultiSelect && value.trim()) picked[i] = [];
              }}
            />
          </div>
        </div>
      {/each}
    </div>
    <div class="actions">
      <button type="button" class="primary" disabled={!ready} onclick={submit}>
        {texts.questionSend}
      </button>
    </div>
  {/if}
</section>

<style>
  section {
    border-radius: 12px;
    padding: 14px;
    background: var(--raise);
  }
  .pending {
    background: color-mix(in srgb, var(--moon) 9%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--moon) 45%, transparent);
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 14px;
    margin-top: 10px;
  }
  .question {
    display: flex;
    flex-direction: column;
    gap: 6px;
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
