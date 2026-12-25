<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { onMount, untrack } from 'svelte';
  import { Sessions, Usage } from '../../../bindings/luna/internal/app';
  import type { AgentUsage, Usage as Report } from '../../../bindings/luna/internal/core';
  import { quotaParts } from '../quota.ts';
  import { texts } from '../texts.ts';
  import { compactTokens } from '../tokens.ts';
  import { keepUsage, resetTime } from '../view.ts';

  // What the session spent, or the provider's limit when it tells one.
  let { sessionId }: { sessionId: string } = $props();

  let usage = $state.raw<AgentUsage | null>(null);
  let limit = $state.raw<Report | undefined>(undefined);
  const tokens = $derived((usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0));
  const parts = $derived(limit && !limit.error ? quotaParts(limit.windows ?? []) : []);
  const detail = $derived(usage ? describe(usage, limit) : '');

  function describe(spent: AgentUsage, report: Report | undefined) {
    const lines: string[] = [];
    if (report && !report.error) {
      lines.push([report.name, report.plan].filter(Boolean).join(' · '));
      for (const w of report.windows ?? []) {
        const zera = w.resetsAt
          ? `, ${texts.usageResets(resetTime(w.resetsAt)).toLowerCase()}`
          : '';
        lines.push(`${texts.usageWindow(w.minutes)}: ${Math.round(w.percent)}%${zera}`);
      }
    }
    lines.push(`Esta sessão: ${tokens.toLocaleString('pt-BR')} tokens`);
    lines.push(
      spent.costKnown
        ? `Custo estimado: US$ ${(spent.costMicros / 1_000_000).toFixed(4)}`
        : 'Custo desconhecido',
    );
    if (spent.tokenLimit) lines.push(`Limite: ${spent.tokenLimit.toLocaleString('pt-BR')} tokens`);
    if (spent.moneyLimitMicros)
      lines.push(`Limite: US$ ${(spent.moneyLimitMicros / 1_000_000).toFixed(2)}`);
    if (spent.uncertain) lines.push('Uso incompleto');
    return lines.join('\n');
  }

  // The provider of the model in use; the answer is kept a minute by the app.
  async function readLimit() {
    const options = await Sessions.Options('luna-native', sessionId);
    const program = `api:${options.model.split(':')[0]}`;
    if (!(await Usage.Programs())?.includes(program)) return (limit = undefined);
    limit = keepUsage(limit, await Usage.Get(program));
  }
  const refresh = () => void readLimit().catch(() => {});

  onMount(() => {
    const id = untrack(() => sessionId);
    let reported = false;
    const off = Events.On('session.billing', ({ data }) => {
      if (data.sessionId !== id) return;
      reported = true;
      usage = data.usage;
      refresh();
    });
    Sessions.AgentUsage(id).then(
      (value) => {
        if (!reported) usage = value;
      },
      () => {},
    );
    refresh();
    return off;
  });
</script>

{#if usage}
  <span class={['usage', { uncertain: usage.uncertain }]} title={detail} aria-label={detail}>
    {#each parts as part, i (part.text)}
      {i ? ' · ' : ''}<span class={part.level}>{part.text}</span>
    {:else}
      {compactTokens(tokens)} tokens
    {/each}
  </span>
{/if}

<style>
  .usage {
    margin-left: auto;
    color: var(--muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .high,
  .uncertain {
    color: var(--moon);
  }
  .full {
    color: var(--error);
  }
</style>
