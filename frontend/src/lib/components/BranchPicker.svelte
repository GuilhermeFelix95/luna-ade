<script lang="ts">
  import { Sessions } from '../../../bindings/luna/internal/app';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';

  let {
    projectId,
    sessionId = '',
    onfail,
  }: {
    projectId: string;
    sessionId?: string;
    onfail: (error: unknown) => void;
  } = $props();

  let current = $state('');
  let branches = $state.raw<string[]>([]);
  let open = $state(false);
  let busy = $state(false);
  let creating = $state('');
  let box = $state<HTMLDivElement>();

  $effect(() => {
    const [p, s] = [projectId, sessionId];
    if (!p && !s) return;
    Sessions.Branches(p, s).then(
      (res) => {
        current = res.current;
        branches = res.branches ?? [];
      },
      () => {
        current = '';
        branches = [];
      },
    );
  });

  function outside(event: MouseEvent) {
    if (open && box && !box.contains(event.target as Node)) open = false;
  }

  $effect(() => {
    if (!open) return;
    window.addEventListener('mousedown', outside);
    return () => window.removeEventListener('mousedown', outside);
  });

  async function choose(name: string, create = false) {
    if (busy || !name.trim()) return;
    busy = true;
    try {
      const res = await Sessions.SwitchBranch(projectId, sessionId, name.trim(), create);
      current = res.current;
      branches = res.branches ?? [];
      creating = '';
      open = false;
    } catch (error) {
      onfail(error);
    }
    busy = false;
  }
</script>

{#if branches.length > 0 || current}
  <div class="branch-picker" bind:this={box}>
    <button
      type="button"
      class="chip branch-btn"
      aria-expanded={open}
      aria-label={texts.branchLabel}
      title={texts.branchLabel}
      onclick={() => (open = !open)}
    >
      <Icon name="branch" />
      <span>{current || 'HEAD'}</span>
      <Icon name="down" />
    </button>
    {#if open}
      <div class="popover" role="menu">
        <div class="list">
          {#each branches as name (name)}
            <button
              type="button"
              class={{ item: true, active: name === current }}
              disabled={busy || name === current}
              onclick={() => choose(name, false)}
            >
              {name}
            </button>
          {/each}
        </div>
        <form
          class="new"
          onsubmit={(e) => {
            e.preventDefault();
            void choose(creating, true);
          }}
        >
          <input
            type="text"
            placeholder={texts.branchNewPlaceholder}
            bind:value={creating}
            disabled={busy}
          />
          <button type="submit" class="primary" disabled={busy || !creating.trim()}>
            {texts.branchCreate}
          </button>
        </form>
      </div>
    {/if}
  </div>
{/if}

<style>
  .branch-picker {
    position: relative;
    display: inline-flex;
  }
  .branch-btn :global(svg:last-child) {
    width: 12px;
    height: 12px;
    opacity: 0.7;
  }
  .popover {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 0;
    z-index: 30;
    min-width: 220px;
    max-width: 300px;
    padding: 6px;
    border-radius: 10px;
    background: var(--raise);
    border: 1px solid var(--line);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .list {
    display: flex;
    flex-direction: column;
    max-height: 200px;
    overflow: auto;
    gap: 2px;
  }
  .item {
    text-align: left;
    padding: 6px 8px;
    border-radius: 6px;
    background: none;
    border: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .item:hover:not(:disabled) {
    background: color-mix(in srgb, var(--moon) 14%, transparent);
  }
  .item.active {
    color: var(--accent);
    font-weight: 600;
  }
  .new {
    display: flex;
    gap: 6px;
    border-top: 1px solid var(--line);
    padding-top: 6px;
  }
  .new input {
    flex: 1;
    min-width: 0;
    padding: 5px 8px;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: var(--surface, var(--raise));
    color: inherit;
    font: inherit;
    font-size: 12px;
  }
</style>
