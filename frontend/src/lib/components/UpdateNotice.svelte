<script lang="ts">
  import { onMount } from 'svelte';
  import { Updates } from '../../../bindings/luna/internal/app';
  import type { Update } from '../../../bindings/luna/internal/services';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';

  // Looked for once, when Luna opens. Nothing is installed without a click.
  type Row = Update & { state: 'new' | 'updating' | 'done' | 'failed' };
  let rows = $state<Row[]>([]);

  onMount(() => {
    // Offline or a check that failed: nothing is shown.
    Updates.Check().then(
      (found) => (rows = (found ?? []).map((u) => ({ ...u, state: 'new' }))),
      () => {},
    );
  });

  async function update(row: Row) {
    row.state = 'updating';
    try {
      row.latest = await Updates.Run(row.program);
      row.state = 'done';
      app.updates++; // the model lists are asked again
    } catch {
      row.state = 'failed';
    }
  }

  const dismiss = (row: Row) => (rows = rows.filter((r) => r !== row));
</script>

{#if rows.length}
  <div class="updates" role="status">
    {#each rows as row (row.program)}
      <div class="row">
        {#if row.state === 'new'}
          <span>{texts.updateAvailable(row.name, row.latest, row.current)}</span>
        {:else if row.state === 'updating'}
          <span>{texts.updating(row.name)}</span>
        {:else if row.state === 'done'}
          <span>{texts.updated(row.name, row.latest)}</span>
        {:else}
          <span>{texts.updateFailed(row.name)} <code>{row.program} update</code></span>
        {/if}
        {#if row.state !== 'done'}
          <button class="primary" disabled={row.state === 'updating'} onclick={() => update(row)}>
            {row.state === 'updating'
              ? '…'
              : row.state === 'failed'
                ? texts.tryAgain
                : texts.update}
          </button>
        {/if}
        {#if row.state !== 'updating'}
          <button class="quiet" onclick={() => dismiss(row)}>
            {row.state === 'done' ? texts.close : texts.later}
          </button>
        {/if}
      </div>
    {/each}
  </div>
{/if}

<style>
  .updates {
    flex: none;
    margin: 10px 12px 0;
    padding: 4px 12px;
    background: var(--raise);
    border-radius: 12px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 36px;
  }
  span {
    flex: 1;
    min-width: 0;
    user-select: text;
  }
  .primary {
    width: 128px;
    white-space: nowrap;
  }
</style>
