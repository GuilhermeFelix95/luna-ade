<script lang="ts">
  import type { Item } from '../../../bindings/luna/internal/core';
  import { withoutFolder } from '../files.ts';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';
  import Markdown from './Markdown.svelte';
  import Mentions from './Mentions.svelte';
  import Shot from './Shot.svelte';
  import Typed from './Typed.svelte';

  // What the agent thought and did between two messages.
  let {
    steps,
    folder,
    fresh,
    writing,
    onstep,
  }: {
    steps: Item[];
    folder: string;
    fresh: Set<number>;
    writing: boolean;
    onstep: () => void;
  } = $props();
  const title = (step: Item) => withoutFolder(step.title ?? '', folder);

  let open = $state(false);
  const tools = $derived(steps.filter((s) => s.type === 'tool'));
  const failed = $derived(tools.filter((s) => s.status === 'failed').length);
  const images = $derived(tools.flatMap((s) => s.images ?? []));
  const details = (step: Item) =>
    [step.input === step.title ? '' : step.input, step.output].filter(Boolean).join('\n\n');
  const running = $derived(
    tools.findLast((s) => s.status === 'pending' || s.status === 'in_progress'),
  );
  const label = $derived(
    [
      steps.length > tools.length ? texts.thought : '',
      tools.length ? texts.actions(tools.length) : '',
    ]
      .filter(Boolean)
      .join(' · '),
  );
</script>

<div class={['steps-card', { open, active: !!running }]}>
  <button type="button" class="head" aria-expanded={open} onclick={() => (open = !open)}>
    <span class="chevron" aria-hidden="true"><Icon name="right" /></span>
    {#if running}
      <span class="live-dot" aria-hidden="true"></span>
    {/if}
    <span class="summary-text">
      <span class="label">{label}</span>
      {#if failed}<span class="failed">· {texts.failedActions(failed)}</span>{/if}
      {#if running}<span class="running" title={running.title}>{title(running)}</span>{/if}
    </span>
  </button>
  <div class={['collapse', { open }]}>
    <div class="collapse-inner">
      {#if open}
        <div class="steps">
          {#each steps as step (step.seq)}
            {#if step.type === 'tool' && details(step)}
              <details class={['tool', step.status]}>
                <summary><Mentions text={title(step)} /></summary>
                <!-- What the agent sent: shown as text only. -->
                <pre>{details(step)}</pre>
              </details>
            {:else if step.type === 'tool'}
              <p class={['tool', step.status]}><Mentions text={title(step)} /></p>
            {:else}
              <div class="thought muted">
                <Typed
                  text={step.text ?? ''}
                  fresh={fresh.has(step.seq)}
                  writing={writing && step.seq === steps.at(-1)?.seq}
                  {onstep}
                >
                  {#snippet children(text)}<Markdown {text} />{/snippet}
                </Typed>
              </div>
            {/if}
          {/each}
        </div>
      {/if}
    </div>
  </div>
</div>
{#each images as name (name)}
  <Shot {name} />
{/each}

<style>
  .steps-card {
    max-width: 72ch;
    border-radius: 10px;
    background: color-mix(in srgb, var(--surface) 72%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--line) 80%, transparent);
    transition:
      background-color var(--motion-fast),
      box-shadow var(--motion-fast);
  }
  .steps-card.active {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 34%, var(--line));
  }
  .steps-card:hover {
    background: color-mix(in srgb, var(--raise) 72%, transparent);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    min-height: 32px;
    padding: 5px 11px;
    background: none;
    border: 0;
    border-radius: 10px;
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 500;
    text-align: left;
    cursor: pointer;
  }
  .head:hover {
    filter: none;
    color: var(--text);
  }
  .chevron {
    display: inline-flex;
    flex: none;
    transition: transform var(--motion-fast);
  }
  .chevron :global(svg) {
    width: 13px;
    height: 13px;
  }
  .open .chevron {
    transform: rotate(90deg);
  }
  .live-dot {
    width: 6px;
    height: 6px;
    flex: none;
    border-radius: 50%;
    background: var(--accent);
    animation: step-pulse 1.3s ease-in-out infinite;
  }
  .summary-text {
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
    overflow: hidden;
  }
  .label {
    flex: none;
  }
  .failed,
  .tool.failed {
    color: var(--error);
  }
  .running {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
    opacity: 0.85;
  }
  .collapse {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    transition:
      grid-template-rows var(--motion-base),
      opacity var(--motion-fast);
  }
  .collapse.open {
    grid-template-rows: 1fr;
    opacity: 1;
  }
  .collapse-inner {
    overflow: hidden;
    min-height: 0;
  }
  .steps {
    display: grid;
    gap: 8px;
    min-width: 0;
    padding: 8px 12px 11px;
    border-top: 1px solid color-mix(in srgb, var(--line) 75%, transparent);
  }
  .tool {
    min-width: 0;
    padding-left: 10px;
    border-left: 2px solid var(--line);
    font-size: 12.5px;
    overflow-wrap: anywhere;
  }
  .tool summary {
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  .tool.pending,
  .tool.in_progress {
    border-color: var(--accent);
  }
  .thought {
    font-size: 13px;
  }
  pre {
    max-height: 220px;
    margin-top: 6px;
    padding: 8px 10px;
    overflow: auto;
    border-radius: 8px;
    background: var(--term);
    font-size: 12px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  @keyframes step-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.35;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .live-dot {
      animation: none;
    }
    .collapse {
      transition: none;
    }
  }
</style>
