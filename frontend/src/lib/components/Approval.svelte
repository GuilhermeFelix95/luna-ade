<script lang="ts">
  import type { Item } from '../../../bindings/luna/internal/core';
  import { texts } from '../texts.ts';

  let {
    item,
    isolated,
    onanswer,
  }: { item: Item; isolated: boolean; onanswer: (optionId: string) => void } = $props();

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
    <p class="muted">{isolated ? texts.inWorktree : texts.inProjectFolder}</p>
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
    border-radius: 12px;
    padding: 14px;
    background: var(--raise);
  }
  .pending {
    background: color-mix(in srgb, var(--moon) 9%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--moon) 45%, transparent);
  }
  pre {
    margin: 8px 0;
    padding: 9px 12px;
    max-height: 240px;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    background: var(--term);
    color: #dfe0ee;
    border-radius: 8px;
  }
  .options {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
  }
</style>
