<script lang="ts">
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';

  // Toggles @luna-question for every message in this session.
  let {
    session,
    on = $bindable(false),
    onfail,
  }: { session: Session; on?: boolean; onfail: (error: unknown) => void } = $props();

  let busy = $state(false);
  const hint = $derived(on ? texts.questionToggleOn : texts.questionToggleOff);

  $effect(() => {
    const id = session.id;
    Sessions.QuestionOn(id).then((value) => (on = value), onfail);
  });

  async function toggle() {
    if (busy) return;
    busy = true;
    const next = !on;
    try {
      await Sessions.SetQuestionOn(session.id, next);
      on = next;
    } catch (error) {
      onfail(error);
    }
    busy = false;
  }
</script>

<button
  type="button"
  class={['quiet', 'icon', 'question-toggle', { on }]}
  aria-pressed={on}
  aria-label={hint}
  title={hint}
  disabled={busy}
  onclick={toggle}
>
  <Icon name="question" />
</button>

<style>
  .question-toggle {
    flex: none;
  }
  .question-toggle.on {
    color: var(--accent);
    background: var(--raise);
  }
</style>
