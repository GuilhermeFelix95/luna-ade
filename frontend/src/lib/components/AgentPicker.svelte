<script lang="ts">
  import { tick } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Choice, ModelOptions } from '../../../bindings/luna/internal/core';
  import { app } from '../state.svelte.ts';
  import { pluginDriverName, plugins } from '../plugins/plugins.svelte.ts';
  import { texts } from '../texts.ts';
  import { providerEntries } from '../view.ts';
  import Icon from './Icon.svelte';

  // One pill for provider, model and effort. sessionId is empty before the
  // session exists; status reloads the lists when the session's agent opens.
  let {
    agentId,
    sessionId = '',
    status = '',
    onprovider,
    onfail,
  }: {
    agentId: string;
    sessionId?: string;
    status?: string;
    onprovider: (id: string) => void;
    onfail: (message: string) => void;
  } = $props();

  let options = $state.raw<ModelOptions | null>(null);
  let failed = $state(false);
  let attempts = $state(0);
  let latest = 0; // only the newest answer is shown

  async function apply(request: Promise<ModelOptions>) {
    const mine = ++latest;
    const result = await request;
    if (mine === latest) options = result;
  }

  let loaded = '';
  $effect(() => {
    void [status, attempts, app.updates];
    const key = `${agentId} ${sessionId}`;
    if (key !== loaded) options = null;
    loaded = key;
    failed = false;
    const request = apply(Sessions.Options(agentId, sessionId));
    const mine = latest;
    request.catch(() => mine === latest && (failed = !options));
  });

  const nameOf = (choices: Choice[] | null | undefined, id: string) =>
    choices?.find((c) => c.id === id)?.name ?? id;

  async function choose(kind: 'model' | 'effort', value: string) {
    if (!options) return;
    const previous = nameOf(options.models, options.model);
    onfail('');
    try {
      await apply(Sessions.Choose(agentId, sessionId, kind, value));
    } catch {
      onfail(kind === 'model' ? texts.modelKept(previous) : texts.effortKept);
    }
  }

  const provider = $derived(
    texts.providers[agentId as keyof typeof texts.providers] ||
      pluginDriverName(agentId) ||
      agentId,
  );
  const model = $derived(
    failed ? texts.defaultModel : !options ? '…' : nameOf(options.models, options.model),
  );
  const effort = $derived(options?.efforts?.length ? nameOf(options.efforts, options.effort) : '');
  const shown = $derived([provider, model, effort].filter(Boolean).join(' · '));
  const needsProvider = $derived(agentId === 'luna-native' && !!options && !options.models?.length);

  let root: HTMLDivElement;
  let trigger: HTMLButtonElement;
  let search = $state<HTMLInputElement>();
  let open = $state(false);
  let query = $state('');

  const searchable = $derived((options?.models?.length ?? 0) > 8);
  const found = $derived(
    (options?.models ?? []).filter((m) =>
      `${m.group ?? ''} ${m.name}`.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );

  async function toggle() {
    open = !open;
    query = '';
    await tick();
    search?.focus();
  }

  function close() {
    open = false;
    trigger.focus();
  }

  function setup(section = '') {
    open = false;
    app.settingsSection = section;
    app.settingsOpen = true;
  }

  function outside(event: Event) {
    if (open && !root.contains(event.target as Node)) open = false;
  }
</script>

<svelte:window onpointerdown={outside} onfocusin={outside} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="agent" bind:this={root} onkeydown={(e) => e.key === 'Escape' && open && close()}>
  <button
    type="button"
    class="pill"
    bind:this={trigger}
    aria-expanded={open}
    aria-label={shown}
    title={shown}
    onclick={toggle}
  >
    <span>
      {provider}{#if model}<span class="model">{' · '}{model}</span>{/if}{effort
        ? ` · ${effort}`
        : ''}
    </span>
    <Icon name="down" />
  </button>
  {#if open}
    <div class="list" role="group" aria-label={texts.agent}>
      <p>{texts.agent}</p>
      <div class="chips">
        {#each providerEntries(app.preferences) as entry (entry.id)}
          <button
            type="button"
            class={{ off: entry.off }}
            aria-pressed={entry.id === agentId}
            title={entry.off ? texts.configure : entry.name}
            onclick={() => (entry.off ? setup() : onprovider(entry.id))}
          >
            {entry.name}
          </button>
        {/each}
        {#each plugins.drivers as entry (entry.id)}
          <button
            type="button"
            aria-pressed={entry.id === agentId}
            title={`${entry.name} (${entry.pluginName})`}
            onclick={() => onprovider(entry.id)}
          >
            {entry.name}
          </button>
        {/each}
      </div>
      <p>{texts.model}</p>
      {#if failed}
        <button type="button" class="row" onclick={() => attempts++}>{texts.retry}</button>
      {:else if !options}
        <span class="note">{texts.loadingModels}</span>
      {:else if needsProvider}
        <button type="button" class="row" onclick={() => setup('apiProviders')}>
          {texts.configureProvider}
        </button>
      {:else}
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
            <button
              type="button"
              class="row"
              aria-pressed={entry.id === options.model}
              onclick={() => choose('model', entry.id)}
            >
              {entry.name}
            </button>
          {:else}
            <span class="note">{texts.noModel}</span>
          {/each}
        </div>
      {/if}
      {#if options?.efforts?.length}
        <p>{texts.effort}</p>
        <div class="chips">
          {#each options.efforts as entry (entry.id)}
            <button
              type="button"
              aria-pressed={entry.id === options.effort}
              onclick={() => choose('effort', entry.id)}
            >
              {entry.name}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .agent {
    position: relative;
    display: flex;
    min-width: 0;
  }
  .pill {
    gap: 6px;
    min-width: 0;
    min-height: 28px;
    max-width: 320px;
    padding: 0 11px;
    font-size: 12.5px;
    font-weight: 400;
    background: var(--surface);
    border-radius: 999px;
  }
  .pill span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pill :global(svg) {
    width: 14px;
    height: 14px;
    color: var(--muted);
  }
  .list {
    position: absolute;
    bottom: calc(100% + 8px);
    left: 0;
    z-index: 30;
    display: grid;
    gap: 6px;
    width: 320px;
    max-height: min(420px, 60vh);
    padding: 10px;
    overflow: auto;
    text-align: left;
    background: var(--surface);
    border-radius: 14px;
    box-shadow:
      0 0 0 1px var(--line),
      var(--shadow);
    transform-origin: bottom left;
    animation: popover-in var(--motion-spring);
  }
  p {
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 600;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .chips button {
    min-height: 26px;
    padding: 0 10px;
    font-size: 12.5px;
    font-weight: 400;
    border-radius: 999px;
  }
  .chips button[aria-pressed='true'] {
    color: var(--on-accent);
    background: var(--accent);
    font-weight: 600;
  }
  .off {
    opacity: 0.5;
  }
  .items {
    display: grid;
    grid-auto-rows: max-content;
    gap: 1px;
    max-height: 180px;
    overflow: auto;
  }
  .row {
    justify-content: flex-start;
    min-height: 28px;
    padding: 4px 10px;
    font-weight: 400;
    text-align: left;
    overflow-wrap: anywhere;
    background: none;
  }
  .row:hover,
  .row[aria-pressed='true'] {
    background: var(--raise);
    filter: none;
  }
  .row[aria-pressed='true'] {
    font-weight: 600;
  }
  .group {
    position: sticky;
    top: 0;
    background: var(--surface);
  }
  .note {
    color: var(--muted);
    font-size: 12.5px;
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
</style>
