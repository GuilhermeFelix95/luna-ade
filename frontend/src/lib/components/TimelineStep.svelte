<script lang="ts">
  import { untrack } from 'svelte';
  import type { Item } from '../../../bindings/luna/internal/core';
  import { withoutFolder } from '../files.ts';
  import { texts } from '../texts.ts';
  import { describe, type Action } from '../timeline.ts';
  import { formatDuration } from '../turns.ts';
  import Icon from './Icon.svelte';
  import Markdown from './Markdown.svelte';
  import Mentions from './Mentions.svelte';
  import Typed from './Typed.svelte';

  // One step of the activity card: what the agent thought or did. The raw
  // command and its output only show when the row is opened.
  let {
    item,
    folder,
    count,
    now,
    busy,
    writing,
    isFresh,
    open,
    ontoggle,
  }: {
    item: Item;
    folder: string;
    count: number;
    now: number; // unix seconds, while the turn runs
    busy: boolean;
    writing: boolean;
    isFresh: boolean;
    open: boolean;
    ontoggle: (row: HTMLElement | null) => void;
  } = $props();

  // Rows that arrive during the turn slide in; history is just there.
  const enter = untrack(() => busy);

  const icons = {
    think: 'spark',
    read: 'file',
    open: 'file',
    edit: 'pencil',
    write: 'newFile',
    list: 'folder',
    search: 'search',
    fetch: 'globe',
    test: 'terminal',
    build: 'terminal',
    run: 'terminal',
    use: 'zap',
    ask: 'question',
    other: 'zap',
  } as const satisfies Record<Action, string>;

  const step = $derived(
    item.type === 'thought'
      ? { action: 'think' as const, object: '', command: '' }
      : describe(item, folder),
  );
  const unfinished = $derived(item.status === 'pending' || item.status === 'in_progress');
  const running = $derived(writing || (unfinished && busy));
  const failed = $derived(item.status === 'failed');
  const verb = $derived(texts.timeline[step.action][running ? 1 : 0]);
  const elapsed = $derived(
    running && item.at && now > item.at ? formatDuration(now - item.at) : '',
  );
  const stopped = $derived(unfinished && !busy);
  const note = $derived(
    [count > 1 ? `×${count}` : '', stopped ? texts.stepStopped : elapsed]
      .filter(Boolean)
      .join(' · '),
  );
  const sections = $derived.by(() => {
    if (item.type !== 'tool') return [];
    const input = step.command || (item.input === item.title ? '' : item.input);
    // A title that says more than the friendly name stays within reach.
    const asked = input || (step.action === 'other' ? '' : item.title);
    return [
      {
        label: step.command ? texts.stepCommand : texts.stepInput,
        text: withoutFolder(asked ?? '', folder),
      },
      { label: texts.stepOutput, text: item.output ?? '' },
    ].filter((s) => s.text);
  });
  const expandable = $derived(item.type === 'thought' || sections.length > 0);
</script>

{#snippet label()}
  <span class="icon" aria-hidden="true"><Icon name={icons[step.action]} /></span>
  {#if verb}<span class="verb">{verb}</span>{/if}
  <span class="object" title={step.object}><Mentions text={step.object} /></span>
  <span class="note">{note}</span>
  <span class="state">
    {#if failed}
      <span aria-hidden="true"><Icon name="close" /></span>
      <span class="sr">{texts.stepFailed}</span>
    {:else if !running && !stopped}
      <span class="check" aria-hidden="true"><Icon name="check" /></span>
    {/if}
  </span>
{/snippet}

<li class={['step-row', { enter, running, failed }]}>
  {#if expandable}
    <button
      type="button"
      class="row"
      aria-expanded={open}
      onclick={(e) => ontoggle(e.currentTarget.closest('li'))}
    >
      {@render label()}
    </button>
  {:else}
    <div class="row">{@render label()}</div>
  {/if}
  {#if open && expandable}
    <div class="detail">
      {#if item.type === 'thought'}
        <div class="thought muted">
          <Typed text={item.text ?? ''} fresh={isFresh} {writing}>
            {#snippet children(text)}
              <Markdown {text} streaming={writing} />
            {/snippet}
          </Typed>
        </div>
      {:else}
        {#each sections as section (section.label)}
          <!-- What the agent sent: shown as text only. -->
          <section>
            <header>{section.label}</header>
            <pre>{section.text}</pre>
          </section>
        {/each}
      {/if}
    </div>
  {/if}
</li>

<style>
  .step-row {
    position: relative;
    min-width: 0;
    list-style: none;
  }
  .enter {
    animation: row-in 0.55s cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  /* The thread between one icon and the next. */
  .step-row::before {
    content: '';
    position: absolute;
    left: 19px;
    top: 31px;
    width: 1px;
    height: 18px;
    background: var(--line);
  }
  .step-row:last-child::before {
    display: none;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    height: 40px;
    padding: 0 8px;
    border-radius: 10px;
    background: none;
    color: var(--muted);
    font-size: 13px;
    font-weight: 400;
    text-align: left;
    transition: background var(--motion-fast);
  }
  button.row:hover {
    filter: none;
    background: color-mix(in srgb, var(--text) 4%, transparent);
  }
  button.row:focus-visible {
    outline-offset: -2px;
  }
  .icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--raise);
    transition:
      color 0.4s,
      border-color 0.4s,
      box-shadow 0.4s;
  }
  .icon :global(svg),
  .state :global(svg) {
    width: 13px;
    height: 13px;
  }
  .verb {
    flex: none;
    color: var(--text);
    font-weight: 500;
  }
  .object {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .note {
    margin-left: auto;
    flex: none;
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
  }
  .state {
    flex: none;
    display: flex;
    width: 13px;
    color: var(--add);
  }
  .check {
    display: flex;
  }
  .enter .check :global(path) {
    stroke-dasharray: 30;
    animation: draw 0.5s ease-out both;
  }
  .running .row {
    background: linear-gradient(
      90deg,
      color-mix(in srgb, var(--accent) 9%, transparent),
      transparent 80%
    );
  }
  .running .icon {
    color: var(--accent);
    border-color: color-mix(in srgb, var(--accent) 55%, transparent);
    box-shadow: 0 0 14px color-mix(in srgb, var(--accent) 28%, transparent);
  }
  .running .verb {
    color: transparent;
    background: linear-gradient(100deg, var(--muted) 35%, var(--text) 50%, var(--muted) 65%) 0 0 /
      250% 100%;
    -webkit-background-clip: text;
    background-clip: text;
    animation: shine 1.7s linear infinite;
  }
  .failed .icon,
  .failed .verb,
  .failed .state {
    color: var(--error);
  }
  .failed .icon {
    border-color: color-mix(in srgb, var(--error) 40%, transparent);
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
    margin: 2px 8px 8px 42px;
  }
  .thought {
    font-size: 13px;
  }
  section {
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--term);
    overflow: hidden;
  }
  header {
    padding: 5px 12px;
    border-bottom: 1px solid var(--line);
    color: var(--muted);
    font-size: 11.5px;
  }
  pre {
    padding: 9px 12px;
    font-size: 12px;
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  @keyframes row-in {
    from {
      opacity: 0;
      transform: translateY(14px);
    }
  }
  @keyframes draw {
    from {
      stroke-dashoffset: 30;
    }
  }
  @keyframes shine {
    from {
      background-position: 100% 0;
    }
    to {
      background-position: -60% 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .enter,
    .enter .check :global(path),
    .running .verb {
      animation: none;
    }
    .running .verb {
      color: var(--text);
      background: none;
    }
    .icon,
    .row {
      transition: none;
    }
  }
</style>
