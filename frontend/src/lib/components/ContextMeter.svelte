<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { onMount, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { ContextUsage } from '../../../bindings/luna/internal/core';
  import { texts } from '../texts.ts';
  import { shortTokens as short } from '../tokens.ts';

  // How full the conversation's context window is. Hidden until the agent says.
  // The parent recreates this component for each session.
  let { sessionId }: { sessionId: string } = $props();

  let usage = $state.raw<ContextUsage | null>(null);
  const percent = $derived(
    usage?.size ? Math.min(100, Math.round((usage.used / usage.size) * 100)) : 0,
  );

  onMount(() => {
    const id = untrack(() => sessionId);
    let reported = false;
    const off = Events.On('session.context', ({ data }) => {
      if (data.sessionId !== id) return;
      reported = true;
      usage = data.usage;
    });
    Sessions.Context(id).then(
      (now) => !reported && (usage = now),
      () => {},
    );
    return off;
  });
</script>

{#if usage?.size}
  {const label = $derived(texts.context(short(usage.used), short(usage.size), percent))}
  <span
    class={['context', { high: percent >= 80, full: percent >= 100 }]}
    role="meter"
    aria-label={label}
    aria-valuenow={percent}
    aria-valuemin="0"
    aria-valuemax="100"
    title={label}
  >
    <span class="track"><span style:width={`${percent}%`}></span></span>
    {short(usage.used)}/{short(usage.size)}
  </span>
{/if}

<style>
  .context {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    margin-left: auto;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  /* The send button keeps to the right without the meter too. */
  .context + :global(.send) {
    margin-left: 4px;
  }
  .track {
    width: 48px;
    height: 4px;
    overflow: hidden;
    background: var(--line);
    border-radius: 999px;
  }
  .track span {
    display: block;
    height: 100%;
    background: var(--accent);
    border-radius: 999px;
  }
  .high .track span {
    background: var(--moon);
  }
  .full .track span {
    background: var(--error);
  }
</style>
