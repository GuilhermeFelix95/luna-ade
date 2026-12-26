<script lang="ts">
  import type { Item } from '../../../bindings/luna/internal/core';
  import { withoutFolder } from '../files.ts';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';
  import Markdown from './Markdown.svelte';
  import Mentions from './Mentions.svelte';
  import Shot from './Shot.svelte';
  import Typed from './Typed.svelte';

  // What the agent thought and did in a turn: a link under its answer, or the
  // live line by the panther (lead says what is going on).
  let {
    steps,
    folder,
    fresh,
    writing,
    lead,
    named = true,
  }: {
    steps: Item[];
    folder: string;
    fresh: Set<number>;
    writing: boolean;
    lead?: string;
    named?: boolean; // the live line may give the running command's name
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
  const label = $derived(tools.length ? texts.actions(tools.length) : texts.thought);
</script>

<div class={['activity', { open }]}>
  {#if lead !== undefined}
    <span class="lead" title={running?.title}>{named && running ? title(running) : lead}</span>
  {/if}
  <button type="button" class="head" aria-expanded={open} onclick={() => (open = !open)}>
    {#if lead !== undefined}<span aria-hidden="true">·</span>{/if}
    <span>{label}</span>
    {#if failed}<span class="failed">· {texts.failedActions(failed)}</span>{/if}
    <span class="chevron" aria-hidden="true"><Icon name="down" /></span>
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
                >
                  {#snippet children(text)}<Markdown
                      {text}
                      streaming={writing && step.seq === steps.at(-1)?.seq}
                    />{/snippet}
                </Typed>
              </div>
            {/if}
          {/each}
        </div>
      {/if}
    </div>
  </div>
</div>
{#if images.length}
  <div class="shots">
    {#each images as name (name)}
      <Shot {name} />
    {/each}
  </div>
{/if}

<style>
  /* The parts sit in the line of whoever holds them; the list takes a row of
     its own below. */
  .activity {
    display: contents;
  }
  .lead {
    min-width: 0;
    max-width: 60%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .head {
    flex: none;
    gap: 5px;
    min-height: 22px;
    padding: 0 7px;
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 400;
    background: none;
    border-radius: 6px;
  }
  .head:hover,
  .open .head {
    filter: none;
    color: var(--text);
    background: var(--raise);
  }
  .chevron {
    display: inline-flex;
    transition: transform var(--motion-fast);
  }
  .chevron :global(svg) {
    width: 12px;
    height: 12px;
  }
  .open .chevron {
    transform: rotate(180deg);
  }
  .failed,
  .tool.failed {
    color: var(--error);
  }
  .collapse,
  .shots {
    flex-basis: 100%;
    min-width: 0;
  }
  .collapse:not(.open) {
    height: 0;
    overflow: hidden;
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
    padding: 4px 0 6px 12px;
    text-align: left;
    border-left: 1px solid var(--line);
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
  @media (prefers-reduced-motion: reduce) {
    .collapse {
      transition: none;
    }
  }
</style>
