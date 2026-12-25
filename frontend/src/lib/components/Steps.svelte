<script lang="ts">
  import type { Item } from '../../../bindings/luna/internal/core';
  import { withoutFolder } from '../files.ts';
  import { texts } from '../texts.ts';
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

  let open = $state(false); // the content is only built once it is asked for
  const tools = $derived(steps.filter((s) => s.type === 'tool'));
  const failed = $derived(tools.filter((s) => s.status === 'failed').length);
  const images = $derived(tools.flatMap((s) => s.images ?? [])); // never hidden
  // What a tool has to show beyond its title.
  const details = (step: Item) =>
    [step.input === step.title ? '' : step.input, step.output].filter(Boolean).join('\n\n');
  // The command under way stays in sight while the block is closed.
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

<details bind:open>
  <summary class="head">
    {label}
    {#if failed}<span class="failed">· {texts.failedActions(failed)}</span>{/if}
    {#if running}<span class="running" title={running.title}>{running.title}</span>{/if}
  </summary>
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
          <div class="muted">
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
</details>
{#each images as name (name)}
  <Shot {name} />
{/each}

<style>
  summary {
    cursor: pointer;
    overflow-wrap: anywhere;
  }
  .head {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  pre {
    max-height: 220px;
    margin-top: 6px;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .failed,
  .tool.failed {
    color: var(--error);
  }
  .running {
    margin-left: 8px;
    color: var(--muted);
  }
  .steps {
    display: grid;
    gap: 8px;
    min-width: 0;
    margin-top: 8px;
  }
  .tool {
    min-width: 0;
    padding-left: 10px;
    border-left: 2px solid var(--line);
    overflow-wrap: anywhere;
  }
  .tool.pending,
  .tool.in_progress {
    border-color: var(--accent);
  }
</style>
