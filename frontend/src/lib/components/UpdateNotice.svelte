<script lang="ts">
  import { onMount } from 'svelte';
  import { Updates } from '../../../bindings/luna/internal/app';
  import type { Update } from '../../../bindings/luna/internal/services';
  import { app, attemptBackground, loadPreferences } from '../state.svelte.ts';
  import { texts } from '../texts.ts';

  const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

  type Row = Update & { state: 'new' | 'updating' | 'done' | 'failed' };
  let rows = $state<Row[]>([]);
  let checking = false;
  const dismissed = new Set<string>();

  async function scan() {
    if (checking) return;
    checking = true;
    try {
      const [found, auto] = await Promise.all([
        Updates.Check().catch(() => [] as Update[]),
        Updates.AutoUpdate().catch(() => false),
      ]);
      const list = (found ?? []).filter((u) => !dismissed.has(`${u.program}@${u.latest}`));
      if (!list.length) return;

      if (auto) {
        for (const item of list) {
          const existing = rows.find((r) => r.program === item.program);
          if (existing && (existing.state === 'updating' || existing.state === 'done')) continue;
          try {
            const latest = await Updates.Run(item.program);
            app.updates++;
            void attemptBackground(loadPreferences);
            upsert({ ...item, latest, state: 'done' });
            setTimeout(() => {
              rows = rows.filter((r) => !(r.program === item.program && r.state === 'done'));
            }, 8000);
          } catch {
            upsert({ ...item, state: 'failed' });
          }
        }
        return;
      }

      for (const item of list) {
        const existing = rows.find((r) => r.program === item.program);
        if (!existing) rows = [...rows, { ...item, state: 'new' }];
      }
    } finally {
      checking = false;
    }
  }

  function upsert(next: Row) {
    const idx = rows.findIndex((r) => r.program === next.program);
    if (idx >= 0) {
      rows[idx] = next;
    } else {
      rows = [...rows, next];
    }
  }

  onMount(() => {
    void scan();
    const timer = setInterval(() => void scan(), CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
  });

  async function update(row: Row) {
    row.state = 'updating';
    try {
      row.latest = await Updates.Run(row.program);
      row.state = 'done';
      app.updates++; // the model lists are asked again
      void attemptBackground(loadPreferences);
    } catch {
      row.state = 'failed';
    }
  }

  function dismiss(row: Row) {
    dismissed.add(`${row.program}@${row.latest}`);
    rows = rows.filter((r) => r !== row);
  }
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
          <span>
            {texts.updateFailed(row.name)} <code>{row.command || `${row.program} update`}</code>
          </span>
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
