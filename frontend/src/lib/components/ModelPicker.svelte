<script lang="ts">
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Choice, ModelOptions } from '../../../bindings/luna/internal/core';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import Picker from './Picker.svelte';

  // Model and effort of an agent. sessionId is empty before the session exists;
  // status reloads the lists when the session's agent opens.
  let {
    agentId,
    sessionId = '',
    status = '',
    onfail,
  }: {
    agentId: string;
    sessionId?: string;
    status?: string;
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

  const nameOf = (choices: Choice[] | null, id: string) =>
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
  function openProviders() {
    app.settingsSection = 'apiProviders';
    app.settingsOpen = true;
  }
</script>

{#if failed}
  <Picker
    label={texts.model}
    value=""
    shown={texts.defaultModel}
    entries={[
      { id: 'default', name: texts.defaultModel },
      { id: 'retry', name: texts.retry },
    ]}
    onpick={(id) => id === 'retry' && attempts++}
  />
{:else if !options}
  <span class="wait" title={texts.loadingModels}>…</span>
  <span class="wait" title={texts.loadingModels}>…</span>
{:else}
  {#if options.models?.length}
    <Picker
      label={texts.model}
      value={options.model}
      shown={nameOf(options.models, options.model)}
      entries={options.models}
      onpick={(id) => choose('model', id)}
    />
  {:else if agentId === 'luna-native'}
    <button type="button" class="setup-provider" title={texts.noLunaModels} onclick={openProviders}>
      {texts.configureProvider}
    </button>
  {/if}
  {#if options.efforts?.length}
    <Picker
      label={texts.effort}
      value={options.effort}
      shown={nameOf(options.efforts, options.effort)}
      entries={options.efforts}
      onpick={(id) => choose('effort', id)}
    />
  {/if}
{/if}

<style>
  .wait {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 76px;
    height: 30px;
    color: var(--muted);
    background: var(--surface);
    border-radius: 999px;
  }
  .setup-provider {
    height: 30px;
    padding: 0 10px;
    font-size: 12px;
    color: var(--accent);
    background: var(--surface);
    border-radius: 999px;
    white-space: nowrap;
  }
</style>
