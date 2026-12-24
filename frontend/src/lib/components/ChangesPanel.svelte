<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { onMount, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import type { Diff, File, Publication } from '../../../bindings/luna/internal/services';
  import { app, saveLayout } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { diffLines, errorText } from '../view.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import GitActions from './GitActions.svelte';

  // The parent recreates this component for each session.
  let { session }: { session: Session } = $props();

  const refreshEvery = 1500;
  const maxLines = 3000;

  let files = $state.raw<File[]>([]);
  let publication = $state.raw<Publication | null>(null);
  let selected = $state('');
  let diff = $state.raw<Diff | null>(null);
  let loaded = $state(false);
  let failure = $state('');
  let acting = $state(false);
  let reverting = $state(false);

  const current = $derived(files.find((f) => f.path === selected));
  const shown = $derived(diffLines(diff?.text ?? '', maxLines));
  const done = $derived(files.filter((f) => f.accepted).length);

  let request = 0; // only the newest answer is used

  async function show(path: string) {
    const id = untrack(() => session.id);
    const mine = ++request;
    if (path !== selected) diff = null;
    selected = path;
    if (!path) return;
    try {
      const next = await Sessions.FileDiff(id, path);
      if (mine === request) diff = next;
    } catch (error) {
      if (mine === request) failure = errorText(error);
    }
  }

  async function refresh() {
    try {
      const id = untrack(() => session.id);
      const list = (await Sessions.Files(id)) ?? [];
      files = list;
      publication = await Sessions.Publication(id);
      failure = '';
      await show(list.some((f) => f.path === selected) ? selected : (list[0]?.path ?? ''));
    } catch (error) {
      failure = errorText(error);
    }
    loaded = true;
  }

  // Runs refresh soon, at most once per interval while events keep coming.
  let timer: ReturnType<typeof setTimeout> | undefined;
  function later() {
    timer ||= setTimeout(() => {
      timer = undefined;
      if (!app.panelCollapsed) void refresh();
    }, refreshEvery);
  }

  $effect(() => {
    void session.status;
    if (!app.panelCollapsed) untrack(() => void refresh());
  });

  onMount(() => {
    const id = untrack(() => session.id);
    const offItem = Events.On('session.item', ({ data }) => {
      if (data.sessionId === id && data.item.type === 'tool') later();
    });
    const offOutput = Events.On('terminal.output', ({ data }) => {
      if (data.sessionId === id) later();
    });
    window.addEventListener('focus', later); // edits made outside Luna
    return () => {
      offItem();
      offOutput();
      window.removeEventListener('focus', later);
      clearTimeout(timer);
    };
  });

  // The fingerprint ties the action to the content on screen.
  async function act(action: (id: string, path: string, print: string) => Promise<unknown>) {
    if (!diff || acting) return;
    acting = true;
    let problem = '';
    try {
      await action(session.id, selected, diff.fingerprint);
    } catch (error) {
      problem = errorText(error);
    }
    await refresh();
    if (problem) failure = problem;
    acting = false;
  }

  async function edit() {
    try {
      await Sessions.Edit(session.id, selected);
    } catch (error) {
      failure = errorText(error);
    }
  }
</script>

<aside class={{ collapsed: app.panelCollapsed }} aria-label={texts.changes}>
  <header>
    {#if !app.panelCollapsed}
      <h2>{texts.changes}</h2>
      <button class="quiet" onclick={refresh}>{texts.refresh}</button>
    {/if}
    <button
      class="quiet"
      aria-label={app.panelCollapsed ? texts.expand : texts.collapse}
      title={app.panelCollapsed ? texts.expand : texts.collapse}
      onclick={() => {
        app.panelCollapsed = !app.panelCollapsed;
        saveLayout();
      }}
    >
      {app.panelCollapsed ? '⟨' : '⟩'}
    </button>
  </header>
  {#if !app.panelCollapsed}
    <ul>
      {#each files as file (file.path)}
        <li>
          <button
            class="quiet"
            aria-current={file.path === selected}
            onclick={() => show(file.path)}
          >
            <code>{file.status}</code>
            <span class="path">{file.path}</span>
            <span class="state">
              {file.committed ? texts.committed : file.accepted ? texts.accepted : texts.pending}
            </span>
          </button>
        </li>
      {:else}
        <li class="muted empty">{loaded ? texts.noChanges : texts.computing}</li>
      {/each}
    </ul>
    {#if failure}<p class="failure" role="alert">{failure}</p>{/if}
    {#if current}
      <div class="actions">
        <button disabled={!diff || acting || current.accepted} onclick={() => act(Sessions.Accept)}>
          {texts.accept}
        </button>
        <button disabled={!diff || acting} onclick={() => (reverting = true)}>
          {texts.reject}
        </button>
        <button class="quiet" onclick={edit}>{texts.openEditor}</button>
      </div>
    {/if}
    <!-- File content is untrusted: shown as text, never as markup. -->
    <div class="diff">
      {#if current && !diff}
        <p class="muted note">{texts.computing}</p>
      {:else if diff}
        {#each shown.lines as line, i (i)}
          <div class={line.kind}>{line.text}</div>
        {:else}
          <p class="muted note">{texts.noTextDiff}</p>
        {/each}
        {#if shown.cut || diff.truncated}<p class="muted note">{texts.diffCut}</p>{/if}
      {/if}
    </div>
    <footer>
      <GitActions
        id={session.id}
        {publication}
        summary={files.length ? texts.acceptedCount(done, files.length) : ''}
        onchanged={refresh}
      />
    </footer>
  {/if}
</aside>

{#if reverting}
  <ConfirmDialog
    title={texts.revertTitle(selected)}
    body={texts.revertBody}
    confirm={texts.revert}
    onanswer={(confirmed) => {
      reverting = false;
      if (confirmed) void act(Sessions.Reject);
    }}
  />
{/if}

<style>
  aside {
    display: flex;
    flex-direction: column;
    width: 320px;
    min-width: 0;
    min-height: 0;
    background: var(--side);
    border-left: 1px solid var(--line);
  }
  .collapsed {
    width: 36px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 56px;
    flex: none;
    padding: 0 7px 0 14px;
    border-bottom: 1px solid var(--line);
  }
  .collapsed header {
    justify-content: center;
    padding: 0;
  }
  h2 {
    flex: 1;
    font-size: 13px;
  }
  ul {
    list-style: none;
    max-height: 35%;
    overflow: auto;
    padding: 6px 7px;
  }
  li button {
    display: flex;
    gap: 8px;
    width: 100%;
    padding: 4px 6px;
    text-align: left;
  }
  li button[aria-current='true'] {
    background: var(--panel);
    border-color: var(--line);
  }
  .path {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .state {
    color: var(--muted);
  }
  .empty {
    padding: 4px 7px;
  }
  .failure {
    padding: 4px 14px;
    color: var(--error);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 8px 14px;
  }
  .diff {
    flex: 1;
    min-height: 0;
    overflow: auto;
    border-top: 1px solid var(--line);
    background: var(--bg);
    font-family: ui-monospace, 'JetBrains Mono', 'DejaVu Sans Mono', monospace;
    font-size: 12px;
    user-select: text;
  }
  .diff div {
    width: fit-content;
    min-width: 100%;
    padding: 0 14px;
    white-space: pre;
  }
  .add {
    background: var(--add-bg);
    color: var(--add);
  }
  .del {
    background: var(--del-bg);
    color: var(--error);
  }
  .hunk {
    color: var(--muted);
  }
  .note {
    padding: 8px 14px;
    font-family: system-ui, sans-serif;
  }
  footer {
    display: flex;
    flex-direction: column;
    justify-content: center;
    height: var(--bottom);
    flex: none;
    padding: 8px 14px;
    border-top: 1px solid var(--line);
  }
</style>
