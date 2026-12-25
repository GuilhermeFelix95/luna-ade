<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { onMount, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import type { Diff, File, Publication } from '../../../bindings/luna/internal/services';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { diffLines, errorText } from '../view.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import GitActions from './GitActions.svelte';

  // The parent recreates this component for each session. While not visible only
  // the list of files is kept up to date, for its count.
  let {
    session,
    visible,
    oncount,
  }: {
    session: Session;
    visible: boolean;
    oncount: (files: number) => void;
  } = $props();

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
  // Another agent at work in the same folder: undoing may undo its work too.
  const shared = $derived(
    !session.branch &&
      app.sessions.some(
        (s) =>
          s.id !== session.id &&
          s.worktree === session.worktree &&
          !s.branch &&
          !s.archivedAt &&
          !['exited', 'error'].includes(s.status),
      ),
  );

  let request = 0; // only the newest answer is used

  let alive = true;
  let refreshSeq = 0;

  async function show(path: string) {
    const id = untrack(() => session.id);
    const mine = ++request;
    if (path !== selected) diff = null;
    selected = path;
    if (!path) return;
    try {
      const next = await Sessions.FileDiff(id, path);
      if (!alive || mine !== request) return;
      if (diff && next.fingerprint === diff.fingerprint && next.text === diff.text) return;
      diff = next;
    } catch (error) {
      if (alive && mine === request) failure = errorText(error);
    }
  }

  export async function refresh() {
    const mine = ++refreshSeq;
    try {
      const id = untrack(() => session.id);
      const list = (await Sessions.Files(id)) ?? [];
      if (!alive || mine !== refreshSeq) return;
      files = list;
      oncount(list.length);
      failure = '';
      if (untrack(() => visible)) {
        if (session.branch) {
          const pub = await Sessions.Publication(id);
          if (!alive || mine !== refreshSeq) return;
          publication = pub;
        }
        await show(list.some((f) => f.path === selected) ? selected : (list[0]?.path ?? ''));
      }
    } catch (error) {
      if (alive && mine === refreshSeq) failure = errorText(error);
    }
    if (alive && mine === refreshSeq) loaded = true;
  }

  // Runs refresh soon, at most once per interval while events keep coming.
  let timer: ReturnType<typeof setTimeout> | undefined;
  function later() {
    timer ||= setTimeout(() => {
      timer = undefined;
      void refresh();
    }, refreshEvery);
  }

  $effect(() => {
    void [session.status, visible];
    untrack(() => void refresh());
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
    const poll = setInterval(() => {
      if (visible && document.hasFocus()) void refresh();
    }, 3000);
    return () => {
      alive = false;
      offItem();
      offOutput();
      window.removeEventListener('focus', later);
      clearInterval(poll);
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

<ul>
  {#each files as file (file.path)}
    <li>
      <button class="quiet" aria-current={file.path === selected} onclick={() => show(file.path)}>
        <code>{file.status}</code>
        <span class="path">{file.path}</span>
        <span class="state">
          {file.committed ? texts.committed : file.accepted ? texts.accepted : texts.pending}
        </span>
      </button>
    </li>
  {:else}
    {#if !failure}
      <li class="muted empty">{loaded ? texts.noChanges : texts.computing}</li>
    {/if}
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
{#if session.branch}
  <footer>
    <GitActions
      id={session.id}
      {publication}
      summary={files.length ? texts.acceptedCount(done, files.length) : ''}
      onchanged={refresh}
    />
  </footer>
{/if}

{#if reverting}
  <ConfirmDialog
    title={texts.revertTitle(selected)}
    body={`${session.branch ? texts.revertBody : texts.revertFolderBody}${shared ? ` ${texts.revertShared}` : ''}`}
    confirm={texts.revert}
    onanswer={(confirmed) => {
      reverting = false;
      if (confirmed) void act(Sessions.Reject);
    }}
  />
{/if}

<style>
  ul {
    list-style: none;
    max-height: 34%;
    overflow: auto;
  }
  li button {
    justify-content: flex-start;
    width: 100%;
    padding: 0 8px;
    text-align: left;
    background: none;
    font-weight: 400;
  }
  li button[aria-current='true'] {
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  li code {
    width: 14px;
    color: var(--accent);
  }
  .path {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .state {
    color: var(--muted);
    font-size: 11.5px;
  }
  .empty {
    padding: 4px 8px;
  }
  .failure {
    padding: 4px 8px;
    color: var(--error);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 8px 0;
  }
  .diff {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 8px 0;
    background: var(--surface);
    border-radius: 12px;
    font-family: 'JetBrains Mono', 'Ubuntu Sans Mono', ui-monospace, monospace;
    font-size: 12px;
    line-height: 1.7;
    user-select: text;
  }
  .diff div {
    width: fit-content;
    min-width: 100%;
    padding: 0 12px;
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
    padding: 4px 12px;
  }
  footer {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: var(--bottom);
    flex: none;
    padding-top: 10px;
  }
</style>
