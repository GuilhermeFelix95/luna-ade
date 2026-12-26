<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { onMount, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { ContextUsage } from '../../../bindings/luna/internal/core';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';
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
    <Icon name="gauge" />
    {short(usage.used)}/{short(usage.size)}
  </span>
{/if}

<style>
  .context {
    display: flex;
    flex: none;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    color: var(--muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .context :global(svg) {
    width: 14px;
    height: 14px;
  }
  .high {
    color: var(--moon);
  }
  .full {
    color: var(--error);
  }
</style>
