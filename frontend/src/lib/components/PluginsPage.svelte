<script lang="ts">
  import { onMount } from 'svelte';
  import { Plugins } from '../../../bindings/luna/internal/app';
  import type { Plugin } from '../../../bindings/luna/internal/services';
  import { loadPlugins, plugins } from '../plugins/plugins.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';

  let asking = $state<Plugin | null>(null); // waiting for the user to trust it
  let failure = $state('');

  async function run(action: () => Promise<unknown>) {
    failure = '';
    try {
      await action();
    } catch (error) {
      failure = errorText(error);
    }
  }

  const errorOf = (p: Plugin) => p.error || plugins.errors[p.id];

  // Read again when the page opens: the user may be writing one right now.
  onMount(() => void run(loadPlugins));

  const set = (id: string, on: boolean) =>
    run(async () => {
      await Plugins.SetEnabled(id, on);
      await loadPlugins();
    });
</script>

<div class="bar">
  <button onclick={() => run(loadPlugins)}>{texts.reloadPlugins}</button>
  <button onclick={() => run(() => Plugins.OpenFolder())}>{texts.openFolder}</button>
</div>
{#if failure}<p class="failure" role="alert">{failure}</p>{/if}
{#if plugins.safe}<p class="note">{texts.pluginsSafe}</p>{/if}
{#each plugins.list as plugin (plugin.id)}
  <div class="plugin">
    <b>{plugin.name} <span>{plugin.version}</span></b>
    <small class={{ failure: errorOf(plugin) }}>
      {errorOf(plugin) ? texts.pluginFailed(errorOf(plugin)) : plugin.description}
    </small>
    <button
      role="switch"
      aria-checked={plugin.enabled}
      aria-label={texts.enablePlugin(plugin.name)}
      title={texts.enablePlugin(plugin.name)}
      onclick={() => (plugin.enabled ? set(plugin.id, false) : (asking = plugin))}
    ></button>
  </div>
{:else}
  <p class="note">{texts.noPlugins}</p>
{/each}

{#if asking}
  <ConfirmDialog
    title={texts.trustTitle(asking.name)}
    body={`${texts.trustBody} ${texts.trustDetail}`}
    confirm={texts.turnOn}
    onanswer={(yes) => {
      const id = asking!.id;
      asking = null;
      if (yes) void set(id, true);
    }}
  />
{/if}

<style>
  .bar {
    display: flex;
    gap: 6px;
    margin-bottom: 12px;
  }
  .note {
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  .plugin {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 2px 16px;
    padding: 12px 0;
    border-top: 1px solid var(--line);
  }
  b span {
    color: var(--muted);
    font-weight: 400;
  }
  small {
    grid-column: 1;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  .failure {
    color: var(--error);
  }
  [role='switch'] {
    display: flex;
    grid-column: 2;
    grid-row: 1 / span 2;
    justify-content: flex-start;
    width: 40px;
    height: 22px;
    padding: 2px;
    background: var(--line);
    border-radius: 999px;
  }
  [role='switch']::after {
    width: 18px;
    height: 18px;
    content: '';
    background: var(--surface);
    border-radius: 50%;
    box-shadow: var(--shadow);
  }
  [role='switch'][aria-checked='true'] {
    justify-content: flex-end;
    background: var(--accent);
  }
</style>
