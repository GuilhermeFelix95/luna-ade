<script lang="ts">
  import { onMount } from 'svelte';
  import { Usage } from '../../../bindings/luna/internal/app';
  import type { Usage as Report } from '../../../bindings/luna/internal/core';
  import { texts } from '../texts.ts';
  import { resetTime, tokenCount, usageLevel } from '../view.ts';

  let { program }: { program: string } = $props();

  let report = $state<Report | null>(null);
  let failed = $state(false);
  const name = $derived(texts.usageNames[program as keyof typeof texts.usageNames] ?? program);
  const command = $derived(texts.usageCommands[program as keyof typeof texts.usageCommands]);
  const plan = $derived(report?.plan ? report.plan[0].toUpperCase() + report.plan.slice(1) : '');

  onMount(() => {
    Usage.Get(program).then(
      (found) => (report = found),
      () => (failed = true),
    );
  });
</script>

<section>
  <h3>
    {name}{#if plan}<small>{plan}</small>{/if}
  </h3>
  {#if failed || report?.error === 'failed'}
    <p>{texts.usageFailed}</p>
  {:else if !report}
    <p>{texts.usageLoading}</p>
  {:else if report.error === 'login'}
    <p>{texts.usageLogin} <code>{command}</code></p>
  {:else if report.tokens}
    <div class="count">
      <span>{texts.usageToday}</span>
      <span>{texts.usageTokens(tokenCount(report.tokens.today))}</span>
    </div>
    <div class="count">
      <span>{texts.usageWeek}</span>
      <span>{texts.usageTokens(tokenCount(report.tokens.week))}</span>
    </div>
    <p>{texts.usageLocal}</p>
  {:else}
    {#each report.windows ?? [] as limit (limit.minutes)}
      {const percent = $derived(Math.round(limit.percent))}
      <div class={['line', usageLevel(percent)]}>
        <span>{texts.usageWindow(limit.minutes)}</span>
        <span
          class="track"
          role="meter"
          aria-label={texts.usageWindow(limit.minutes)}
          aria-valuenow={percent}
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <i style:width="{Math.min(percent, 100)}%"></i>
        </span>
        <span class="percent">{percent}%</span>
        {#if limit.resetsAt}<small>{texts.usageResets(resetTime(limit.resetsAt))}</small>{/if}
      </div>
    {/each}
  {/if}
</section>

<style>
  section {
    display: grid;
    gap: 8px;
    margin-top: 8px;
    padding: 12px 14px;
    background: var(--raise);
    border-radius: 12px;
  }
  h3 {
    margin: 0;
    font-size: 13px;
  }
  h3 small {
    margin-left: 8px;
    color: var(--muted);
    font-weight: 400;
  }
  p {
    margin: 0;
    color: var(--muted);
    user-select: text;
  }
  .count {
    display: flex;
    justify-content: space-between;
    font-variant-numeric: tabular-nums;
  }
  .line {
    display: grid;
    grid-template-columns: 64px 1fr 40px;
    align-items: center;
    gap: 2px 10px;
  }
  .line small {
    grid-column: 2 / -1;
    color: var(--muted);
    font-size: 11.5px;
  }
  .track {
    height: 6px;
    overflow: hidden;
    background: var(--line);
    border-radius: 999px;
  }
  .track i {
    display: block;
    height: 100%;
    background: var(--accent);
    border-radius: 999px;
  }
  .high i {
    background: var(--moon);
  }
  .full i {
    background: var(--error);
  }
  .percent {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
</style>
