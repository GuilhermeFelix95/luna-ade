<script lang="ts">
  import { mergeUI, toggleReturn } from '../merged.svelte.ts';
  import { slide } from 'svelte/transition';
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
  let branchPerRequest = $state(false);

  async function refresh() {
    const [next, , branchPref] = await Promise.all([
      Plugins.OfficialList(),
      loadPlugins(),
      Plugins.WorktreeBranchPerRequest(),
    ]);
    officials = next;
    branchPerRequest = branchPref;
  }

  const toggleBranchPerRequest = () =>
    run(async () => {
      const next = !branchPerRequest;
      await Plugins.SetWorktreeBranchPerRequest(next);
      branchPerRequest = next;
    });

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

  const officialHooks = $derived(plugins.list.filter((p) => p.source === 'oficial'));
  const communityPlugins = $derived(plugins.list.filter((p) => p.source !== 'oficial'));

  const set = (id: string, on: boolean) =>
    run(async () => {
      await Plugins.SetEnabled(id, on);
      await loadPlugins();
    });
</script>

{#if failure}<p class="failure" role="alert">{failure}</p>{/if}
<section class="group" aria-labelledby="official-plugins-title">
  <div class="group-head">
    <h3 id="official-plugins-title">{texts.officialPlugins}</h3>
    <span class="pill official-tag">Oficial</span>
  </div>
  <p class="note">{texts.officialPluginsHint}</p>
  <div class="cards">
    {#each officials as item (item.id)}
      <article class={['card', { off: !item.enabled }]}>
        <div class="card-top">
          <b>{item.name}</b>
          <span class="pill official-tag">Oficial</span>
          <code class="pill cmd">{item.command}</code>
        </div>
        <small>{item.description}</small>
        <div class="card-switch">
          <Switch
            checked={item.enabled}
            label={texts.enablePlugin(item.name)}
            onclick={() => setOfficial(item.id, !item.enabled)}
          />
        </div>
      </article>
    {/each}
    {#each officialHooks as plugin (plugin.id)}
      <article class={['card', { off: !plugin.enabled }]}>
        <div class="card-top">
          <b>{plugin.name}</b>
          <span class="pill official-tag">Oficial</span>
          {#if plugin.hooks?.length}
            <code class="pill cmd">hook: {plugin.hooks.join(', ')}</code>
          {/if}
        </div>
        <small>{plugin.description}</small>
        <div class="card-switch">
          <Switch
            checked={plugin.enabled}
            label={texts.enablePlugin(plugin.name)}
            onclick={() => set(plugin.id, !plugin.enabled)}
          />
        </div>
        {#if plugin.id === 'worktree-por-conversa' && plugin.enabled}
          <div
            class="sub-option"
            transition:slide={{
              duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180,
            }}
          >
            <div>
              <b>Voltar à main após o merge</b>
              <small>
                {mergeUI.returnToMain
                  ? 'Após arquivar, abre a conversa mais recente da main.'
                  : 'Após arquivar, abre o início do projeto.'}
              </small>
            </div>
            <Switch
              checked={mergeUI.returnToMain}
              label="Voltar à main após o merge"
              onclick={toggleReturn}
            />
          </div>
          <div
            class="sub-option"
            transition:slide={{
              duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180,
            }}
          >
            <div>
              <b>Criar branches por pedido</b>
              <small>
                {branchPerRequest
                  ? 'Orienta o agente a abrir uma branch dedicada por pedido na worktree para PRs menores.'
                  : 'O agente continua trabalhando na branch atual da worktree sem criar novas branches.'}
              </small>
            </div>
            <Switch
              checked={branchPerRequest}
              label="Criar branches por pedido"
              onclick={toggleBranchPerRequest}
            />
          </div>
        {/if}
      </article>
    {/each}
  </div>
</section>

<section class="group" aria-labelledby="community-plugins-title">
  <div class="group-head">
    <h3 id="community-plugins-title">{texts.communityPlugins}</h3>
  </div>
  <div class="toolbar">
    <form class="install-row" onsubmit={install}>
      <input aria-label={texts.gitAddress} placeholder={texts.gitExample} bind:value={address} />
      <button disabled={installing || !address.trim()}>
        {installing ? texts.installing : texts.install}
      </button>
    </form>
    <div class="toolbar-actions">
      <button onclick={() => run(refresh)}>{texts.reloadPlugins}</button>
      <button onclick={() => run(() => Plugins.OpenFolder())}>{texts.openFolder}</button>
    </div>
  </div>
  {#if plugins.safe}<p class="note">{texts.pluginsSafe}</p>{/if}
  <div class="cards">
    {#each communityPlugins as plugin (plugin.id)}
      <article class={['card', { off: !plugin.enabled }]}>
        <div class="card-top">
          <b>{plugin.name}</b>
          {#if plugin.version}<span class="pill">{plugin.version}</span>{/if}
        </div>
        {#if
          plugin.goStatus || plugin.hooks?.length || plugin.tools?.length || plugin.drivers?.length
        }
          <div class="caps">
            {#if plugin.goStatus === 'running'}
              <span class="pill cap-running">Go ativo</span>
            {:else if plugin.goStatus === 'stopped'}
              <span class="pill">Go parado</span>
            {/if}
            {#if plugin.hooks?.length}
              <span class="pill">hooks: {plugin.hooks.join(', ')}</span>
            {/if}
            {#if plugin.tools?.length}
              <span class="pill">
                {plugin.tools.length} {plugin.tools.length === 1 ? 'tool' : 'tools'}
              </span>
            {/if}
            {#if plugin.drivers?.length}
              <span class="pill">
                {plugin.drivers.length} {plugin.drivers.length === 1 ? 'driver' : 'drivers'}
              </span>
            {/if}
          </div>
        {/if}
        <small class={{ failure: errorOf(plugin) }}>
          {#if plugins.building === plugin.id}
            {texts.building}
          {:else}
            {errorOf(plugin) ? texts.pluginFailed(errorOf(plugin)) : about(plugin)}
          {/if}
        </small>
        <div class="card-switch">
          <Switch
            checked={plugin.enabled}
            label={texts.enablePlugin(plugin.name)}
            onclick={() => (plugin.enabled ? set(plugin.id, false) : (asking = plugin))}
          />
        </div>
        {#if plugin.source}
          <div class="source">
            <button onclick={() => check(plugin)}>{texts.update}</button>
            {#if upToDate === plugin.id}<span role="status">{texts.upToDate}</span>{/if}
          </div>
        {/if}
      </article>
    {:else}
      <p class="empty-card note">{texts.noPlugins(luna.dev)}</p>
    {/each}
  </div>
</section>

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
  .sub-option {
    grid-column: 1 / -1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    border-top: 1px solid var(--line);
    padding-top: 12px;
    margin-top: 6px;
  }
  .sub-option small {
    display: block;
    margin-top: 5px;
  }
  .group {
    margin-bottom: 24px;
  }
  .group-head {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 4px;
  }
  h3 {
    margin: 0;
    font-size: 13.5px;
    font-weight: 600;
  }
  .note {
    margin: 0 0 10px;
    color: var(--muted);
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .cards {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .card {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 6px 16px;
    padding: 12px 14px;
    background: var(--raise);
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  .card.off {
    opacity: 0.72;
  }
  .card-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    grid-column: 1;
  }
  .card-switch {
    grid-column: 2;
    grid-row: 1 / span 2;
    justify-self: end;
  }
  .pill {
    padding: 2px 7px;
    font-size: 11px;
    line-height: 1.35;
    color: var(--muted);
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 999px;
  }
  .pill.official-tag {
    color: var(--accent);
    font-weight: 600;
    border-color: color-mix(in srgb, var(--accent) 40%, transparent);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }
  .pill.cmd {
    font-family: ui-monospace, 'JetBrains Mono', monospace;
  }
  .toolbar {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 8px 0 12px;
    padding: 10px;
    background: var(--raise);
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  .install-row {
    display: flex;
    gap: 6px;
  }
  .toolbar-actions {
    display: flex;
    gap: 6px;
  }
  input {
    flex: 1;
    min-width: 0;
    padding: 7px 10px;
    color: inherit;
    font: inherit;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  .source {
    display: flex;
    grid-column: 1;
    align-items: center;
    gap: 8px;
    margin-top: 4px;
    color: var(--muted);
  }
  .empty-card {
    margin: 0;
    padding: 14px;
    text-align: center;
    border: 1px dashed var(--line);
    border-radius: 10px;
  }
  small {
    grid-column: 1;
    color: var(--muted);
    font-size: 12px;
    overflow-wrap: anywhere;
  }
  .caps {
    display: flex;
    flex-wrap: wrap;
    grid-column: 1;
    gap: 4px;
  }
  .cap-running {
    color: var(--accent);
  }
  .failure {
    color: var(--error);
  }
</style>
