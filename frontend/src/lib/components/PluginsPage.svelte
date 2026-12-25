<script lang="ts">
  import { luna } from '../selfupdate.svelte.ts';
  import { onMount } from 'svelte';
  import { Plugins } from '../../../bindings/luna/internal/app';
  import type { OfficialPlugin, Plugin } from '../../../bindings/luna/internal/services';
  import { loadPlugins, plugins } from '../plugins/plugins.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import Switch from './Switch.svelte';

  let officials = $state<OfficialPlugin[]>([]);
  let asking = $state<Plugin | null>(null); // waiting for the user to trust it
  let failure = $state('');
  let address = $state('');
  let installing = $state(false);
  let update = $state<{ plugin: Plugin; commits: string[]; target: string } | null>(null);
  let upToDate = $state(''); // the plugin that had nothing new

  async function refresh() {
    const [next] = await Promise.all([Plugins.OfficialList(), loadPlugins()]);
    officials = next;
  }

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
  onMount(() => void run(refresh));

  const setOfficial = (id: string, on: boolean) =>
    run(async () => {
      await Plugins.SetOfficialEnabled(id, on);
      officials = await Plugins.OfficialList();
    });

  const setLevel = (level: string) =>
    run(async () => {
      await Plugins.SetPromptSystemLevel(level);
      officials = await Plugins.OfficialList();
    });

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

{#if failure}<p class="failure" role="alert">{failure}</p>{/if}
<section class="official" aria-labelledby="official-plugins-title">
  <h3 id="official-plugins-title">{texts.officialPlugins}</h3>
  <p class="note">{texts.officialPluginsHint}</p>
  {#each officials as item (item.id)}
    <div class="plugin">
      <b>{item.name} <span>{item.command}</span></b>
      <small>{item.description}</small>
      <Switch
        checked={item.enabled}
        label={texts.enablePlugin(item.name)}
        onclick={() => setOfficial(item.id, !item.enabled)}
      />
      {#if item.id === 'luna-prompt-system' && item.enabled}
        <div class="levels" role="group" aria-label={texts.promptSystemLevel}>
          {#each ['lite', 'full', 'ultra'] as level (level)}
            <button
              class={{ active: item.level === level }}
              aria-pressed={item.level === level}
              onclick={() => setLevel(level)}
            >
              {texts.promptSystemLevels[level]}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/each}
</section>
<h3 class="section">{texts.communityPlugins}</h3>
<div class="bar">
  <button onclick={() => run(refresh)}>{texts.reloadPlugins}</button>
  <button onclick={() => run(() => Plugins.OpenFolder())}>{texts.openFolder}</button>
</div>
<form class="bar" onsubmit={install}>
  <input aria-label={texts.gitAddress} placeholder={texts.gitExample} bind:value={address} />
  <button disabled={installing || !address.trim()}>
    {installing ? texts.installing : texts.install}
  </button>
</form>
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
    <Switch
      checked={plugin.enabled}
      label={texts.enablePlugin(plugin.name)}
      onclick={() => (plugin.enabled ? set(plugin.id, false) : (asking = plugin))}
    />
    {#if plugin.source}
      <div class="source">
        <button onclick={() => check(plugin)}>{texts.update}</button>
        {#if upToDate === plugin.id}<span role="status">{texts.upToDate}</span>{/if}
      </div>
    {/if}
  </div>
{:else}
  <p class="note">{texts.noPlugins(luna.dev)}</p>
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
  .official {
    margin-bottom: 20px;
  }
  h3 {
    margin: 0 0 4px;
    font-size: 13px;
    font-weight: 600;
  }
  .section {
    margin: 16px 0 8px;
  }
  .levels {
    display: flex;
    grid-column: 1;
    gap: 6px;
    margin-top: 8px;
  }
  .levels button {
    padding: 4px 10px;
    font-size: 12px;
    color: var(--muted);
    background: var(--raise);
    border: 1px solid var(--line);
    border-radius: 6px;
    cursor: pointer;
  }
  .levels button.active {
    color: var(--text);
    border-color: var(--accent);
  }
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
  .plugin :global([role='switch']) {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
</style>
