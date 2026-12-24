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
  let address = $state('');
  let installing = $state(false);
  let update = $state<{ plugin: Plugin; commits: string[]; target: string } | null>(null);
  let upToDate = $state(''); // the plugin that had nothing new

  async function run(action: () => Promise<unknown>) {
    failure = '';
    try {
      await action();
    } catch (error) {
      // These are written to be read: no prefix.
      failure = error instanceof Error ? error.message : errorText(error);
    }
  }

  const errorOf = (p: Plugin) => p.error || plugins.errors[p.id];

  // Read again when the page opens: the user may be writing one right now.
  onMount(() => void run(loadPlugins));

  async function install(event: SubmitEvent) {
    event.preventDefault();
    if (installing || !address.trim()) return;
    installing = true;
    await run(async () => {
      await Plugins.Install(address);
      address = '';
      await loadPlugins();
    });
    installing = false;
  }

  const check = (plugin: Plugin) =>
    run(async () => {
      upToDate = '';
      const found = await Plugins.CheckUpdate(plugin.id);
      if (found.commits?.length) {
        update = { plugin, commits: found.commits, target: found.target };
      } else upToDate = plugin.id;
    });

  const apply = (id: string, target: string) =>
    run(async () => {
      await Plugins.Update(id, target);
      await loadPlugins();
    });

  const about = (p: Plugin) =>
    [p.description, p.go && texts.goProgram, p.source].filter(Boolean).join(' · ');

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
<form class="bar" onsubmit={install}>
  <input aria-label={texts.gitAddress} placeholder={texts.gitExample} bind:value={address} />
  <button disabled={installing || !address.trim()}>
    {installing ? texts.installing : texts.install}
  </button>
</form>
{#if failure}<p class="failure" role="alert">{failure}</p>{/if}
{#if plugins.safe}<p class="note">{texts.pluginsSafe}</p>{/if}
{#each plugins.list as plugin (plugin.id)}
  <div class="plugin">
    <b>{plugin.name} <span>{plugin.version}</span></b>
    <small class={{ failure: errorOf(plugin) }}>
      {#if plugins.building === plugin.id}
        {texts.building}
      {:else}
        {errorOf(plugin) ? texts.pluginFailed(errorOf(plugin)) : about(plugin)}
      {/if}
    </small>
    <button
      role="switch"
      aria-checked={plugin.enabled}
      aria-label={texts.enablePlugin(plugin.name)}
      title={texts.enablePlugin(plugin.name)}
      onclick={() => (plugin.enabled ? set(plugin.id, false) : (asking = plugin))}
    ></button>
    {#if plugin.source}
      <div class="source">
        <button onclick={() => check(plugin)}>{texts.update}</button>
        {#if upToDate === plugin.id}<span role="status">{texts.upToDate}</span>{/if}
      </div>
    {/if}
  </div>
{:else}
  <p class="note">{texts.noPlugins}</p>
{/each}

{#if asking}
  <ConfirmDialog
    title={texts.trustTitle(asking.name)}
    body={[asking.go && texts.trustProgram, texts.trustBody, texts.trustDetail]
      .filter(Boolean)
      .join(' ')}
    confirm={texts.turnOn}
    onanswer={(yes) => {
      const id = asking!.id;
      asking = null;
      if (yes) void set(id, true);
    }}
  />
{/if}

{#if update}
  <ConfirmDialog
    title={texts.updateTitle(update.plugin.name)}
    detail={[
      texts.updateDetail(update.commits.length, update.plugin.source),
      ...update.commits,
    ].join('\n')}
    body={texts.updateBody}
    confirm={texts.update}
    onanswer={(yes) => {
      const { plugin, target } = update!;
      update = null;
      if (yes) void apply(plugin.id, target);
    }}
  />
{/if}

<style>
  .bar {
    display: flex;
    gap: 6px;
    margin-bottom: 12px;
  }
  input {
    flex: 1;
    min-width: 0;
    padding: 7px 10px;
    color: inherit;
    font: inherit;
    background: var(--raise);
    border: 1px solid transparent;
    border-radius: 8px;
  }
  .source {
    display: flex;
    grid-column: 1;
    align-items: center;
    gap: 8px;
    margin-top: 6px;
    color: var(--muted);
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
