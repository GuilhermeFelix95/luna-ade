<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { SessionHit } from '../../../bindings/luna/internal/core';
  import { show } from '../grid.svelte.ts';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';
  import Moon from './Moon.svelte';

  let { onclose }: { onclose: () => void } = $props();

  let query = $state('');
  let hits = $state<SessionHit[]>([]);
  let active = $state(0);
  let input = $state<HTMLInputElement>();
  let seq = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const projectName = (id: string) =>
    app.projects.find((p) => p.id === id)?.name ?? texts.noProject;

  async function run(q: string) {
    const mine = ++seq;
    try {
      const found = (await Sessions.Search(q)) ?? [];
      if (mine !== seq) return;
      hits = found;
      active = 0;
    } catch {
      if (mine !== seq) return;
      hits = [];
    }
  }

  onMount(() => {
    void tick().then(() => input?.focus());
    void run('');
    return () => {
      clearTimeout(timer);
      seq++;
    };
  });

  function oninput() {
    clearTimeout(timer);
    timer = setTimeout(() => void run(query), 120);
  }

  function pick(hit: SessionHit) {
    show(hit.sessionId);
    onclose();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onclose();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (hits.length) active = (active + 1) % hits.length;
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (hits.length) active = (active - 1 + hits.length) % hits.length;
      return;
    }
    if (event.key === 'Enter' && hits[active]) {
      event.preventDefault();
      pick(hits[active]);
    }
  }
</script>

<div class="backdrop" role="presentation" onclick={onclose}>
  <div
    class="dialog"
    role="dialog"
    aria-modal="true"
    aria-label={texts.searchSessions}
    tabindex="-1"
    onclick={(event) => event.stopPropagation()}
    {onkeydown}
  >
    <div class="bar">
      <Icon name="search" />
      <input
        bind:this={input}
        bind:value={query}
        type="search"
        placeholder={texts.searchPlaceholder}
        aria-label={texts.searchPlaceholder}
        {oninput}
      />
      <button class="quiet icon" aria-label={texts.close} onclick={onclose}>
        <Icon name="close" />
      </button>
    </div>
    <ul role="listbox">
      {#each hits as hit, i (hit.sessionId)}
        <li role="option" aria-selected={i === active}>
          <button
            class={['hit', 'quiet', { active: i === active }]}
            onmouseenter={() => (active = i)}
            onclick={() => pick(hit)}
          >
            <span class="row">
              <Moon status={hit.status} live />
              <span class="title">{hit.title}</span>
              <small class="project">{projectName(hit.projectId)}</small>
            </span>
            {#if hit.match === 'branch' && hit.branch}
              <small class="detail">{texts.searchMatchBranch}: {hit.branch}</small>
            {:else if hit.match === 'message' && hit.snippet}
              <small class="detail">{hit.snippet}</small>
            {:else if hit.branch}
              <small class="detail">{hit.branch}</small>
            {/if}
          </button>
        </li>
      {:else}
        <li class="empty">{texts.searchEmpty}</li>
      {/each}
    </ul>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding-top: 12vh;
    background: rgb(0 0 0 / 0.35);
  }
  .dialog {
    width: min(560px, 92vw);
    max-height: 70vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--surface);
    border-radius: 14px;
    box-shadow:
      0 0 0 1px var(--line),
      var(--shadow);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--line);
    color: var(--muted);
  }
  .bar :global(svg) {
    width: 16px;
    height: 16px;
    flex: none;
  }
  .bar input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    outline: none;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 6px;
    overflow: auto;
    display: grid;
    gap: 2px;
  }
  .hit {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 2px;
    padding: 8px 10px;
    text-align: left;
    border-radius: 10px;
  }
  .hit.active {
    background: var(--raise);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .row :global(.moon) {
    width: 12px;
    height: 12px;
    margin: 0;
    flex: none;
  }
  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text);
  }
  .project {
    flex: none;
    color: var(--muted);
    font-size: 11.5px;
  }
  .detail {
    padding-left: 20px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
    font-size: 12px;
  }
  .empty {
    padding: 18px;
    text-align: center;
    color: var(--muted);
  }
</style>
