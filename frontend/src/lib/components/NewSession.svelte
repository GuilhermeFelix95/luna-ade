<script lang="ts">
  import { untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Project } from '../../../bindings/luna/internal/core';
  import type { Folder } from '../../../bindings/luna/internal/services';
  import { app, attempt, loadConnections } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { blockedReason } from '../view.ts';
  import CommandMenu from './CommandMenu.svelte';
  import Icon from './Icon.svelte';
  import ModelPicker from './ModelPicker.svelte';
  import Picker from './Picker.svelte';

  export interface Choice {
    agentId: string;
    message: string;
    allowAll: boolean;
    isolate: boolean;
  }

  // The parent recreates this component for each project.
  let {
    project,
    oncreate,
  }: {
    project: Project;
    oncreate: (choice: Choice) => Promise<void>;
  } = $props();

  type Provider = keyof typeof texts.providers;
  const providers = Object.keys(texts.providers) as Provider[];
  const installed = (id: string) => !blockedReason(id, app.preferences);

  // The provider of the last session is proposed, if it can still be used.
  // Permission always starts asking.
  let picked = $state(
    untrack(() => {
      const last = app.sessions.at(-1)?.agentId;
      return providers.find((id) => id === last) ?? 'claude-acp';
    }),
  );
  const agentId = $derived(installed(picked) ? picked : (providers.find(installed) ?? picked));
  let permission = $state('ask');
  let isolate = $state(false);
  let folder = $state.raw<Folder | null>(null);
  let creating = $state(false);
  let failure = $state('');
  let field = $state<HTMLTextAreaElement>();
  let menu = $state<ReturnType<typeof CommandMenu>>();

  const blocked = $derived(blockedReason(agentId, app.preferences));
  // OpenCode also runs providers that need no login of its own.
  const loggedOut = $derived(
    agentId !== 'opencode-acp' &&
      app.connections[agentId === 'codex-acp' ? 'codex' : 'claude'] === 'disconnected',
  );
  const message = $derived(app.drafts[project.id]?.trim() ?? '');
  const ready = $derived(!creating && !project.missing && !!message && !blocked && !loggedOut);

  // Asked again when Settings closes: the user may have logged in there.
  $effect(() => {
    if (!app.settingsOpen) void attempt(loadConnections);
  });

  $effect(() => {
    const id = project.id;
    void attempt(async () => (folder = await Sessions.Inspect(id)));
  });

  async function create() {
    if (!ready) return;
    creating = true;
    await oncreate({
      agentId,
      message,
      allowAll: permission === 'all',
      isolate: isolate && !!folder?.canIsolate,
    });
    creating = false;
  }

  function onkeydown(event: KeyboardEvent) {
    if (menu?.key(event)) return;
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void create();
    }
  }
</script>

<div class="page">
  <div class="box">
    <span class="sky" aria-hidden="true"></span>
    <h2>{texts.whatToDo(project.name)}</h2>
    {#if failure}<p class="danger" role="alert">{failure}</p>{/if}
    <div class="card">
      {#if !blocked}
        <CommandMenu bind:this={menu} {agentId} {field} bind:text={app.drafts[project.id]} />
      {/if}
      <!-- svelte-ignore a11y_autofocus -->
      <textarea
        bind:this={field}
        autofocus
        aria-label={texts.message}
        placeholder={texts.describeHere}
        bind:value={app.drafts[project.id]}
        {onkeydown}
      ></textarea>
      <div class="bar">
        <div class="controls">
          <Picker
            label={texts.agent}
            value={agentId}
            shown={texts.providers[agentId]}
            entries={providers.map((id) => ({
              id,
              name: texts.providers[id],
              off: !installed(id),
            }))}
            onpick={(id) => {
              picked = id as Provider;
              failure = '';
            }}
            onsetup={() => (app.settingsOpen = true)}
          />
          {#if !blocked}
            <ModelPicker {agentId} onfail={(text) => (failure = text)} />
          {/if}
          <fieldset class="seg">
            <legend class="hidden">{texts.permissions}</legend>
            <label>
              <input type="radio" bind:group={permission} value="ask" />{texts.askPermission}
            </label>
            <label class="all">
              <input type="radio" bind:group={permission} value="all" />{texts.allowAll}
            </label>
          </fieldset>
          <label
            class="switch"
            title={folder?.canIsolate ? texts.copyHint : texts.errors.no_commits}
          >
            <input type="checkbox" bind:checked={isolate} disabled={!folder?.canIsolate} />
            <i aria-hidden="true"></i>
            {texts.isolate}
          </label>
        </div>
        <button
          class="primary send"
          aria-label={texts.send}
          title={texts.send}
          disabled={!ready}
          onclick={create}
        >
          <Icon name="up" />
        </button>
      </div>
    </div>
    {#if creating}<p class="muted" role="status">{texts.startingAgent}</p>{/if}
    {#if project.missing}<p class="danger">{texts.missingFolder}</p>{/if}
    {#if blocked}
      <p class="danger">
        {blocked}
        <button onclick={() => (app.settingsOpen = true)}>{texts.openSettings}</button>
      </p>
    {:else if loggedOut}
      <p class="danger">
        {texts.noLogin(texts.providers[agentId])}
        {#if agentId === 'claude-acp'}
          {texts.runClaudeLogin}
        {:else}
          <button onclick={() => (app.settingsOpen = true)}>{texts.connect}</button>
        {/if}
      </p>
    {/if}
  </div>
</div>

<style>
  .page {
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 20px;
  }
  .box {
    display: grid;
    gap: 14px;
    width: 100%;
    max-width: 720px;
    margin: auto;
    text-align: center;
  }
  .sky {
    width: 44px;
    height: 44px;
    margin: 0 auto;
    border-radius: 50%;
    box-shadow: inset -14px 7px 0 0 var(--moon);
  }
  h2 {
    font-size: 24px;
    font-weight: 600;
    letter-spacing: -0.022em;
    margin-bottom: 8px;
    overflow-wrap: anywhere;
  }
  .card {
    position: relative;
    padding: 10px;
    text-align: left;
    background: var(--raise);
    border-radius: 18px;
    box-shadow: var(--shadow);
  }
  .card:focus-within {
    box-shadow:
      0 0 0 1px var(--accent),
      var(--shadow);
  }
  textarea {
    width: 100%;
    min-height: 92px;
    padding: 6px 8px;
    resize: none;
    font: inherit;
    font-size: 14.5px;
    color: inherit;
    background: none;
    border: 0;
    outline: 0;
  }
  .bar {
    display: flex;
    gap: 8px;
    align-items: flex-end;
  }
  .controls {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    min-width: 0;
  }
  .seg {
    display: flex;
    padding: 3px;
    border: 0;
    background: var(--surface);
    border-radius: 999px;
  }
  .hidden,
  input {
    position: absolute;
    opacity: 0;
    width: 1px;
  }
  .seg label {
    display: flex;
    align-items: center;
    height: 24px;
    padding: 0 11px;
    border-radius: 999px;
    color: var(--muted);
    font-weight: 500;
    cursor: pointer;
  }
  .seg label:has(input:checked) {
    background: var(--raise);
    color: var(--text);
  }
  .seg label.all:has(input:checked) {
    background: var(--del-bg);
    color: var(--error);
  }
  .seg label:has(:focus-visible),
  .switch:has(:focus-visible) {
    outline: 2px solid var(--accent);
  }
  .switch {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--muted);
    border-radius: 999px;
    cursor: pointer;
  }
  .switch i {
    position: relative;
    width: 30px;
    height: 18px;
    background: var(--surface);
    border-radius: 999px;
  }
  .switch i::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 12px;
    height: 12px;
    background: var(--muted);
    border-radius: 50%;
    transition: translate 0.15s;
  }
  .switch:has(input:checked) {
    color: var(--text);
  }
  .switch:has(input:checked) i {
    background: var(--accent);
  }
  .switch:has(input:checked) i::after {
    translate: 12px 0;
    background: var(--on-accent);
  }
  .switch:has(input:disabled) {
    opacity: 0.45;
    cursor: default;
  }
  .send {
    width: 34px;
    height: 34px;
    flex: none;
    padding: 0;
    border-radius: 50%;
  }
  p {
    font-size: 12px;
  }
  .danger {
    color: var(--error);
  }
</style>
