<script lang="ts">
  import { untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Project } from '../../../bindings/luna/internal/core';
  import type { Folder } from '../../../bindings/luna/internal/services';
  import { app, attempt } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { blockedReason } from '../view.ts';
  import Icon from './Icon.svelte';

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

  // The agent of the last session is proposed; permission always starts asking.
  let agentId = $state(untrack(() => app.sessions.at(-1)?.agentId ?? 'claude-acp'));
  let permission = $state('ask');
  let isolate = $state(false);
  let folder = $state.raw<Folder | null>(null);
  let creating = $state(false);

  const terminal = $derived(agentId === 'claude-terminal');
  const blocked = $derived(blockedReason(agentId, app.preferences));
  const message = $derived(app.drafts[project.id]?.trim() ?? '');
  const ready = $derived(!creating && !project.missing && (terminal || (!!message && !blocked)));

  $effect(() => {
    const id = project.id;
    void attempt(async () => (folder = await Sessions.Inspect(id)));
  });

  async function create() {
    if (!ready) return;
    creating = true;
    await oncreate({
      agentId,
      message: terminal ? '' : message,
      allowAll: permission === 'all',
      isolate: isolate && !!folder?.canIsolate,
    });
    creating = false;
  }

  function onkeydown(event: KeyboardEvent) {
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
    <div class="card">
      {#if !terminal}
        <!-- svelte-ignore a11y_autofocus -->
        <textarea
          autofocus
          aria-label={texts.message}
          placeholder={texts.describeHere}
          bind:value={app.drafts[project.id]}
          {onkeydown}
        ></textarea>
      {/if}
      <div class="bar">
        <span class="pill" title={texts.agentAuth[agentId as keyof typeof texts.agentAuth]}>
          <select aria-label={texts.agent} bind:value={agentId}>
            {#each Object.entries(texts.agentOptions) as [id, name] (id)}
              <option value={id}>{name}</option>
            {/each}
          </select>
          <Icon name="down" />
        </span>
        <fieldset class="seg">
          <legend class="hidden">{texts.permissions}</legend>
          <label>
            <input type="radio" bind:group={permission} value="ask" />{texts.askPermission}
          </label>
          <label class="all">
            <input type="radio" bind:group={permission} value="all" />{texts.allowAll}
          </label>
        </fieldset>
        <label class="switch">
          <input type="checkbox" bind:checked={isolate} disabled={!folder?.canIsolate} />
          <i aria-hidden="true"></i>
          {texts.isolate}
        </label>
        {#if terminal}
          <button class="primary send wide" disabled={!ready} onclick={create}>
            {texts.openTerminal}
          </button>
        {:else}
          <button
            class="primary send"
            aria-label={texts.send}
            title={texts.send}
            disabled={!ready}
            onclick={create}
          >
            <Icon name="up" />
          </button>
        {/if}
      </div>
    </div>
    {#if creating}<p class="muted" role="status">{texts.startingAgent}</p>{/if}
    {#if project.missing}<p class="danger">{texts.missingFolder}</p>{/if}
    {#if blocked && !terminal}
      <p class="danger">
        {blocked}
        <button onclick={() => (app.settingsOpen = true)}>{texts.openSettings}</button>
      </p>
    {/if}
    {#if permission === 'all'}<p class="danger">{texts.allowAllWarning}</p>{/if}
    {#if folder && !folder.canIsolate}<p class="muted">{texts.errors.no_commits}</p>{/if}
    {#if folder}
      <p class={isolate || folder.canUndo ? 'muted' : 'danger'}>
        {isolate ? texts.copyNote : folder.canUndo ? texts.folderNote : texts.tooBig}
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
    max-width: 640px;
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
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .pill {
    position: relative;
    display: flex;
    align-items: center;
  }
  select {
    appearance: none;
    height: 30px;
    padding: 0 28px 0 12px;
    font: inherit;
    font-weight: 500;
    color: inherit;
    background: var(--surface);
    border: 0;
    border-radius: 999px;
    cursor: pointer;
  }
  .pill :global(svg) {
    position: absolute;
    right: 9px;
    width: 13px;
    height: 13px;
    pointer-events: none;
    color: var(--muted);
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
    margin-left: auto;
    padding: 0;
    border-radius: 50%;
  }
  .send.wide {
    width: auto;
    padding: 0 16px;
    border-radius: 999px;
  }
  p {
    font-size: 12px;
  }
  .danger {
    color: var(--error);
  }
</style>
