<script lang="ts">
  import type { Item } from '../../../bindings/luna/internal/core';
  import { texts } from '../texts.ts';
  import Markdown from './Markdown.svelte';

  // What the agent thought and did between two messages.
  let { steps }: { steps: Item[] } = $props();

  let open = $state(false); // the content is only built once it is asked for
  const tools = $derived(steps.filter((s) => s.type === 'tool'));
  const failed = $derived(tools.filter((s) => s.status === 'failed').length);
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
  <summary>
    {label}
    {#if failed}<span class="failed">· {texts.failedActions(failed)}</span>{/if}
    {#if running}<span class="running" title={running.title}>{running.title}</span>{/if}
  </summary>
  {#if open}
    <div class="steps">
      {#each steps as step (step.seq)}
        {#if step.type === 'tool'}
          <p class={['tool', step.status]}>{step.title}</p>
        {:else}
          <div class="muted"><Markdown text={step.text ?? ''} /></div>
        {/if}
      {/each}
    </div>
  {/if}
</details>

<style>
  summary {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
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
