<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { onMount, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import type { Diff, File, Publication } from '../../../bindings/luna/internal/services';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { diffLines, errorText, splitPath } from '../view.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import GitActions from './GitActions.svelte';
  import Icon from './Icon.svelte';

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
  const badgeClass = (status: string) =>
    status === 'A' || status === '?' ? 'st-a' : status === 'D' ? 'st-d' : 'st-m';
</script>

<ul class="files-card">
  {#each files as file (file.path)}
    {const parts = $derived(splitPath(file.path))}
    <li>
      <button
        class="file-row"
        aria-current={file.path === selected}
        onclick={() => show(file.path)}
      >
        <span class={['st-badge', badgeClass(file.status)]}>{file.status}</span>
        <span class="path" title={file.path}>
          {#if parts.dir}<span class="dir">{parts.dir}</span>{/if}<span class="base">
            {parts.base}
          </span>
        </span>
        {#if file.committed || file.accepted}
          <span class="pill-done">{file.committed ? texts.committed : texts.accepted}</span>
        {:else}
          <span class="pill-pend" title={texts.pending} aria-label={texts.pending}></span>
        {/if}
      </button>
    </li>
  {:else}
    {#if !failure}
      <li class="muted empty">{loaded ? texts.noChanges : texts.computing}</li>
    {/if}
  {/each}
</ul>
{#if failure}<p class="failure" role="alert">{failure}</p>{/if}
<!-- File content is untrusted: shown as text, never as markup. -->
<div class="diff-card">
  {#if current}
    {const parts = $derived(splitPath(current.path))}
    <div class="diff-head">
      <span class="title" title={current.path}>
        {#if parts.dir}<span class="dir">{parts.dir}</span>{/if}{parts.base}
      </span>
      {#if diff && (shown.added || shown.removed)}
        <span class="stat">
          {#if shown.added}<span class="p">+{shown.added}</span>{/if}
          {#if shown.removed}<span class="m">-{shown.removed}</span>{/if}
        </span>
      {/if}
      <div class="diff-actions">
        <button
          class="primary"
          disabled={!diff || acting || current.accepted}
          onclick={() => act(Sessions.Accept)}
        >
          {texts.accept}
        </button>
        <button disabled={!diff || acting} onclick={() => (reverting = true)}>
          {texts.reject}
        </button>
        <button
          class="quiet icon"
          title={texts.openEditor}
          aria-label={texts.openEditor}
          onclick={edit}
        >
          <Icon name="pencil" />
        </button>
      </div>
    </div>
  {/if}
  <div class="diff">
    {#if current && !diff}
      <p class="muted note">{texts.computing}</p>
    {:else if diff}
      {#each shown.lines as line, i (i)}
        {#if line.kind === 'hunk'}
          <div class="d-hunk">
            <span class="range">{line.range ?? line.text}</span>
            {#if line.context}<span class="ctx-fn">{line.context}</span>{/if}
          </div>
        {:else}
          <div class={['d-line', line.kind || 'ctx']}>
            <span class="ln">{line.oldNo ?? ''}</span>
            <span class="ln">{line.newNo ?? ''}</span>
            <span class="sig">{line.sign}</span>
            <span class="code">{line.code}</span>
          </div>
        {/if}
      {:else}
        <p class="muted note">{texts.noTextDiff}</p>
      {/each}
      {#if shown.cut || diff.truncated}<p class="muted note">{texts.diffCut}</p>{/if}
    {/if}
  </div>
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
  .files-card {
    list-style: none;
    max-height: 34%;
    overflow: auto;
    display: grid;
    gap: 2px;
    padding: 5px;
    margin-bottom: 10px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 12px;
  }
  .file-row {
    justify-content: flex-start;
    gap: 8px;
    width: 100%;
    min-height: 32px;
    padding: 5px 8px;
    text-align: left;
    background: none;
    color: var(--muted);
    font-weight: 400;
    font-size: 12.5px;
    border-radius: 8px;
  }
  .file-row:hover {
    background: color-mix(in srgb, var(--raise) 65%, transparent);
    color: var(--text);
    filter: none;
  }
  .file-row[aria-current='true'] {
    background: var(--raise);
    color: var(--text);
    box-shadow: inset 2px 0 0 var(--accent);
  }
  .st-badge {
    width: 18px;
    height: 18px;
    border-radius: 5px;
    display: inline-grid;
    place-items: center;
    font-family: 'JetBrains Mono', 'Ubuntu Sans Mono', ui-monospace, monospace;
    font-size: 10.5px;
    font-weight: 700;
    flex: none;
  }
  .st-m {
    background: color-mix(in srgb, var(--moon) 18%, transparent);
    color: var(--moon);
  }
  .st-a {
    background: var(--add-bg);
    color: var(--add);
  }
  .st-d {
    background: var(--del-bg);
    color: var(--error);
  }
  .path {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .dir {
    color: var(--muted);
    font-weight: 400;
  }
  .base {
    color: var(--text);
    font-weight: 550;
  }
  .pill-done {
    flex: none;
    font-size: 10.5px;
    font-weight: 600;
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--add-bg);
    color: var(--add);
  }
  .pill-pend {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--moon);
    flex: none;
  }
  .empty {
    padding: 6px 8px;
    font-size: 12.5px;
  }
  .failure {
    padding: 4px 8px;
    color: var(--error);
  }
  .diff-card {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--term);
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
  }
  .diff-head {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    padding: 7px 10px 7px 12px;
    background: var(--surface);
    border-bottom: 1px solid var(--line);
    flex: none;
  }
  .diff-head .title {
    flex: 1;
    min-width: 120px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: 'JetBrains Mono', 'Ubuntu Sans Mono', ui-monospace, monospace;
    font-size: 12px;
    font-weight: 600;
  }
  .stat {
    display: inline-flex;
    gap: 5px;
    font-family: 'JetBrains Mono', 'Ubuntu Sans Mono', ui-monospace, monospace;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    flex: none;
  }
  .stat .p {
    color: var(--add);
  }
  .stat .m {
    color: var(--error);
  }
  .diff-actions {
    display: flex;
    align-items: center;
    gap: 5px;
    flex: none;
  }
  .diff-actions button {
    min-height: 26px;
    padding: 0 9px;
    font-size: 12px;
    border-radius: 7px;
  }
  .diff-actions button.icon {
    width: 26px;
    padding: 0;
  }
  .diff {
    flex: 1;
    min-height: 0;
    overflow: auto;
    font-family: 'JetBrains Mono', 'Ubuntu Sans Mono', ui-monospace, monospace;
    font-size: 12px;
    line-height: 1.65;
    user-select: text;
  }
  .d-hunk {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 100%;
    width: max-content;
    padding: 4px 12px;
    background: color-mix(in srgb, var(--raise) 75%, var(--surface));
    color: var(--muted);
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
    font-size: 11.5px;
  }
  .d-hunk:first-child {
    border-top: 0;
  }
  .d-hunk .range {
    color: var(--accent);
    font-weight: 600;
  }
  .d-hunk .ctx-fn {
    color: var(--muted);
    opacity: 0.85;
  }
  .d-line {
    display: grid;
    grid-template-columns: 38px 38px 20px minmax(max-content, 1fr);
    min-width: 100%;
  }
  .d-line .ln {
    padding: 0 8px 0 4px;
    text-align: right;
    color: color-mix(in srgb, var(--muted) 70%, transparent);
    font-variant-numeric: tabular-nums;
    user-select: none;
    border-right: 1px solid color-mix(in srgb, var(--line) 55%, transparent);
  }
  .d-line .sig {
    text-align: center;
    user-select: none;
    font-weight: 600;
  }
  .d-line .code {
    padding: 0 14px 0 4px;
    white-space: pre;
  }
  .d-line.ctx .sig {
    color: transparent;
  }
  .d-line.add {
    background: var(--add-bg);
    box-shadow: inset 3px 0 0 var(--add);
  }
  .d-line.add .ln {
    color: color-mix(in srgb, var(--add) 80%, transparent);
    border-right-color: color-mix(in srgb, var(--add) 22%, transparent);
  }
  .d-line.add .sig {
    color: var(--add);
  }
  .d-line.del {
    background: var(--del-bg);
    box-shadow: inset 3px 0 0 var(--error);
  }
  .d-line.del .ln {
    color: color-mix(in srgb, var(--error) 80%, transparent);
    border-right-color: color-mix(in srgb, var(--error) 22%, transparent);
  }
  .d-line.del .sig {
    color: var(--error);
  }
  .note {
    padding: 10px 12px;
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
