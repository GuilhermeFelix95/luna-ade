<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { onMount, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { AgentUsage } from '../../../bindings/luna/internal/core';

  let { sessionId }: { sessionId: string } = $props();
  let usage = $state.raw<AgentUsage | null>(null);
  const tokens = $derived((usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0));
  const cost = $derived(
    usage?.costKnown ? `US$ ${(usage.costMicros / 1_000_000).toFixed(4)}` : 'custo desconhecido',
  );
  const label = $derived(
    usage
      ? `${tokens.toLocaleString('pt-BR')} tokens · ${cost}${usage.uncertain ? ' · uso incompleto' : ''}${usage.tokenLimit ? ` · limite ${usage.tokenLimit.toLocaleString('pt-BR')} tokens` : ''}${usage.moneyLimitMicros ? ` · limite US$ ${(usage.moneyLimitMicros / 1_000_000).toFixed(2)}` : ''}. Custo estimado; chamadas em andamento podem ultrapassar o limite.`
      : '',
  );
  onMount(() => {
    const id = untrack(() => sessionId);
    let reported = false;
    const off = Events.On('session.billing', ({ data }) => {
      if (data.sessionId !== id) return;
      reported = true;
      usage = data.usage;
    });
    Sessions.AgentUsage(id).then(
      (value) => {
        if (!reported) usage = value;
      },
      () => {},
    );
    return off;
  });
</script>

{#if usage}
  <span class={['usage', { uncertain: usage.uncertain }]} title={label} aria-label={label}>
    {tokens.toLocaleString('pt-BR')} tokens · {cost}{usage.uncertain ? ' · incompleto' : ''}
  </span>
{/if}

<style>
  .usage {
    color: var(--muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .uncertain {
    color: var(--moon);
  }
</style>
