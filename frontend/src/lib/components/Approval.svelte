<script lang="ts">
  import type { Item } from '../../../bindings/luna/internal/core';
  import { texts } from '../texts.ts';

  let { item, onanswer }: { item: Item; onanswer: (optionId: string) => void } = $props();

  const primary = $derived(item.options?.find((o) => o.kind === 'allow_once')?.id);
  const answer = $derived(item.options?.find((o) => o.id === item.answer)?.name);
</script>

<!-- Everything the agent sends here is shown as text, never as markup. -->
<section class={{ pending: !item.resolved }} aria-label={texts.wantsCommand}>
  <b>{texts.wantsCommand}{item.title ? `: ${item.title}` : ''}</b>
  {#if item.text}<pre>{item.text}</pre>{/if}
  {#if item.resolved}
    <p class="muted">{answer ? texts.answered(answer) : texts.cancelledApproval}</p>
  {:else}
    <p class="muted">{texts.inWorktree}</p>
    <div class="options">
      {#each item.options ?? [] as option (option.id)}
        <button class={{ primary: option.id === primary }} onclick={() => onanswer(option.id)}>
          {option.name}
        </button>
      {/each}
    </div>
  {/if}
</section>

<style>
  section {
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 12px;
  }
  .pending {
    border-color: var(--moon);
  }
  pre {
    margin: 8px 0;
    padding: 8px 10px;
    max-height: 240px;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    background: var(--panel);
    border-radius: 6px;
  }
  .options {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
  }
</style>
