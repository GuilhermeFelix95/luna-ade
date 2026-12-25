<script lang="ts">
  import { tick } from 'svelte';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';

  export interface Entry {
    id: string;
    name: string;
    off?: boolean; // listed, but needs to be set up first
    group?: string; // heading above the first entry of each group
  }

  // A pill that opens a list above it.
  let {
    label,
    value,
    shown,
    entries,
    onpick,
    onsetup,
  }: {
    label: string;
    value: string;
    shown: string;
    entries: Entry[];
    onpick: (id: string) => void;
    onsetup?: () => void;
  } = $props();

  let root: HTMLDivElement;
  let trigger: HTMLButtonElement;
  let search = $state<HTMLInputElement>();
  let open = $state(false);
  let query = $state('');

  const searchable = $derived(entries.length > 8);
  const found = $derived(
    entries.filter((e) =>
      `${e.group ?? ''} ${e.name}`.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );

  async function toggle() {
    open = !open && entries.length > 1;
    query = '';
    await tick();
    search?.focus();
  }

  function close() {
    open = false;
    trigger.focus();
  }

  function pick(id: string) {
    close();
    onpick(id);
  }

  function outside(event: Event) {
    if (open && !root.contains(event.target as Node)) open = false;
  }
</script>

<svelte:window onpointerdown={outside} onfocusin={outside} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="menu" bind:this={root} onkeydown={(e) => e.key === 'Escape' && open && close()}>
  <button
    class="pick"
    bind:this={trigger}
    aria-expanded={open}
    aria-label={`${label}: ${shown}`}
    title={`${label}: ${shown}`}
    onclick={toggle}
  >
    <span>{shown}</span>
    <Icon name="down" />
  </button>
  {#if open}
    <div class={['list', { long: searchable }]} role="group" aria-label={label}>
      {#if searchable}
        <input
          bind:this={search}
          bind:value={query}
          aria-label={texts.searchModel}
          placeholder={texts.searchModel}
        />
      {/if}
      <div class="items">
        {#each found as entry, index (entry.id)}
          {#if entry.group && entry.group !== found[index - 1]?.group}
            <p class="group">{entry.group}</p>
          {/if}
          {#if entry.off}
            <div class="off">
              {entry.name}
              <button onclick={() => onsetup?.()}>{texts.configure}</button>
            </div>
          {:else}
            <button aria-pressed={entry.id === value} onclick={() => pick(entry.id)}>
              {entry.name}
            </button>
          {/if}
        {:else}
          <p>{texts.noModel}</p>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .menu {
    position: relative;
    min-width: 76px; /* a short name such as the effort stays readable */
  }
  .pick {
    max-width: min(260px, 100%);
    background: var(--surface);
    border-radius: 999px;
  }
  .pick span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pick :global(svg) {
    flex: none;
    width: 13px;
    height: 13px;
    color: var(--muted);
  }
  .list {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 0;
    z-index: 5;
    display: grid;
    gap: 4px;
    width: 250px;
    padding: 6px;
    text-align: left;
    background: var(--surface);
    border-radius: 12px;
    box-shadow:
      0 0 0 1px var(--line),
      var(--shadow);
    transform-origin: bottom left;
    animation: popover-in var(--motion-spring);
  }
  .long {
    width: 340px; /* model names are long */
  }
  input {
    width: 100%;
    height: 30px;
    padding: 0 10px;
    font: inherit;
    color: inherit;
    background: var(--raise);
    border: 0;
    border-radius: 8px;
  }
  .items {
    display: grid;
    grid-auto-rows: max-content; /* a long name grows its row */
    gap: 1px;
    max-height: 220px;
    overflow: auto;
  }
  .items button {
    justify-content: flex-start;
    padding-block: 4px;
    font-weight: 400;
    text-align: left;
    overflow-wrap: anywhere;
    background: none;
  }
  .items button:hover,
  .items button[aria-pressed='true'] {
    background: var(--raise);
    filter: none;
  }
  .items button[aria-pressed='true'] {
    font-weight: 600;
  }
  .off {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-left: 12px;
    color: var(--muted);
  }
  .off button {
    color: var(--accent);
  }
  .group {
    position: sticky;
    top: 0;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    background: var(--surface);
  }
  p {
    margin: 0;
    padding: 6px 12px;
    color: var(--muted);
  }
</style>
