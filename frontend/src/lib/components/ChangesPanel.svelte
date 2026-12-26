<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { onMount, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import type { Diff, File, Publication } from '../../../bindings/luna/internal/services';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { diffLines, errorText, reviewFiles, splitPath } from '../view.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import GitActions from './GitActions.svelte';
  import Icon from './Icon.svelte';

  // The parent recreates this component for each session. While not visible only
  // the list of files is kept up to date, for its count.
  let {
    session,
    visible,
  }: {
    session: Session;
    visible: boolean;
  } = $props();

  let files = $state.raw<File[]>([]);
  let width = $state(0);
  let open = $state(false);
  let picker: HTMLDivElement;
  let trigger = $state<HTMLButtonElement>();
  const compact = $derived(width < 520 && files.length > 0);

  $effect(() => {
    if (!visible || !compact) open = false;
  });

  function closeList() {
    if (!open) return;
    open = false;
    trigger?.focus();
  }

  function outside(event: Event) {
    if (open && !picker.contains(event.target as Node)) open = false;
  }

  const refreshEvery = 1500;
  const maxLines = 3000;

  let publication = $state.raw<Publication | null>(null);
  let selected = $state('');
  let diff = $state.raw<Diff | null>(null);
  let loaded = $state(false);
  let failure = $state('');
  let acting = $state(false);
  let reverting = $state(false);

  const current = $derived(files.find((f) => f.path === selected));
  const shown = $derived(diffLines(diff?.text ?? '', maxLines));
  const review = $derived(reviewFiles(files));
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
      app.changes[id] = list;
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

  const DIFF_ROW_H = 21;
  const DIFF_OVERSCAN = 30;
  let diffEl = $state<HTMLElement | null>(null);
  let diffScrollTop = $state(0);
  let diffViewportH = $state(600);

  const virtualDiff = $derived.by(() => {
    const all = shown.lines;
    if (all.length <= 200) {
      return { start: 0, end: all.length, topPad: 0, bottomPad: 0, items: all };
    }
    const start = Math.max(0, Math.floor(diffScrollTop / DIFF_ROW_H) - DIFF_OVERSCAN);
    const visibleCount = Math.ceil(diffViewportH / DIFF_ROW_H) + DIFF_OVERSCAN * 2;
    const end = Math.min(all.length, start + visibleCount);
    return {
      start,
      end,
      topPad: start * DIFF_ROW_H,
      bottomPad: (all.length - end) * DIFF_ROW_H,
      items: all.slice(start, end),
    };
  });

  $effect(() => {
    void selected;
    diffScrollTop = 0;
    if (diffEl) diffEl.scrollTop = 0;
  });

  $effect(() => {
    const el = diffEl;
    if (!el) return;
    diffViewportH = el.clientHeight || 600;
    const ro = new ResizeObserver(() => {
      diffViewportH = el.clientHeight || 600;
    });
    ro.observe(el);
    return () => ro.disconnect();
  });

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
    const offWatch = Events.On('worktree.changed', ({ data }) => {
      if (data.sessionId === id && visible) later();
    });
    window.addEventListener('focus', later); // edits made outside Luna
    // Fallback poll only when fsnotify is not actively watching this worktree.
    const poll = setInterval(() => {
      if (!visible || !document.hasFocus()) return;
      void Sessions.WatchingWorktree(id).then((watched) => {
        if (!watched && alive && visible && document.hasFocus()) void refresh();
      });
    }, 5000);
    return () => {
      alive = false;
      offItem();
      offOutput();
      offWatch();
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

<svelte:window
  onpointerdown={outside}
  onfocusin={outside}
  onkeydown={(event) => event.key === 'Escape' && closeList()}
/>

{#if failure}<p class="failure" role="alert">{failure}</p>{/if}
<div class={['review', { compact }]} bind:clientWidth={width}>
  <div class="picker" bind:this={picker}>
    {#if compact}
      <button
        class="toggle"
        bind:this={trigger}
        aria-expanded={open}
        onclick={() => (open = !open)}
      >
        <Icon name="folder" />{texts.filesTab} {files.length}<Icon name="down" />
      </button>
    {/if}
    <div class="list" hidden={compact && !open}>
      {#if files.length}
        <div class="overview">
          <strong>{texts.filesTab}</strong>
          <span>{files.length}</span>
          <span class={{ pending: review.pending > 0 }}>{texts.pendingFiles(review.pending)}</span>
        </div>
      {/if}
      <div class="files-card">
        {#each review.groups as [folder, entries] (folder)}
          <details open>
            <summary>
              <Icon name="right" /><Icon name="folder" />
              <span class="path" title={folder}>{folder || texts.reviewRoot}</span>
              {entries.length}
            </summary>
            <ul>
              {#each entries as file (file.path)}
                <li>
                  <button
                    class="file-row"
                    title={file.path}
                    aria-current={file.path === selected}
                    onclick={() => {
                      closeList();
                      void show(file.path);
                    }}
                  >
                    <span class={['st-badge', badgeClass(file.status)]}>{file.status}</span>
                    <span class="path">{splitPath(file.path).base}</span>
                    {#if file.committed || file.accepted}
                      <span class="pill-done">
                        <Icon name="check" />{file.committed ? texts.committed : texts.accepted}
                      </span>
                    {:else}
                      <span class="sr-only">{texts.pending}</span>
                    {/if}
                  </button>
                </li>
              {/each}
            </ul>
          </details>
        {:else}
          {#if !failure}
            <p class="muted empty">{loaded ? texts.noChanges : texts.computing}</p>
          {/if}
        {/each}
      </div>
    </div>
  </div>
  <!-- File content is untrusted: shown as text, never as markup. -->
  <div class="diff-card">
    {#if current}
      {const parts = $derived(splitPath(current.path))}
      <div class="diff-head">
        <div class="identity" title={current.path}>
          <div class="filename">
            <strong class="path">{parts.base}</strong>
            {#if diff && (shown.added || shown.removed)}
              <span class="stat">
                {#if shown.added}<span class="p">+{shown.added}</span>{/if}
                {#if shown.removed}<span class="m">-{shown.removed}</span>{/if}
              </span>
            {/if}
          </div>
          {#if parts.dir}<div class="dir">{parts.dir.slice(0, -1)}</div>{/if}
        </div>
        <div class="diff-actions">
          <button
            class="primary"
            disabled={!diff || acting || current.accepted}
            onclick={() => act(Sessions.Accept)}
          >
            <Icon name="check" />{texts.accept}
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
    <div
      class="diff"
      bind:this={diffEl}
      onscroll={(e) => (diffScrollTop = e.currentTarget.scrollTop)}
    >
      {#if current && !diff}
        <p class="muted note">{texts.computing}</p>
      {:else if diff}
        {#if virtualDiff.topPad > 0}
          <div style:height={`${virtualDiff.topPad}px`} aria-hidden="true"></div>
        {/if}
        {#each virtualDiff.items as line, idx (virtualDiff.start + idx)}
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
        {#if virtualDiff.bottomPad > 0}
          <div style:height={`${virtualDiff.bottomPad}px`} aria-hidden="true"></div>
        {/if}
        {#if shown.cut || diff.truncated}<p class="muted note">{texts.diffCut}</p>{/if}
      {/if}
    </div>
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
  .review {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: clamp(160px, 25%, 230px) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    gap: 10px;
    position: relative;
  }
  .picker,
  .list {
    display: flex;
    min-height: 0;
    flex-direction: column;
  }
  .list[hidden] {
    display: none;
  }
  .compact {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }
  .toggle {
    align-self: flex-start;
  }
  .compact .list {
    position: absolute;
    inset: 38px auto auto 0;
    z-index: 2;
    width: min(300px, 100%);
    max-height: calc(100% - 38px);
    background: var(--surface);
    border: 1px solid var(--line);
    box-shadow: var(--shadow);
    border-radius: 10px;
    padding: 6px;
  }
  .overview,
  summary,
  .filename,
  .pill-done {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .overview,
  summary,
  .dir {
    color: var(--muted);
    font-size: 12px;
  }
  .overview {
    flex-wrap: wrap;
    padding: 8px 2px;
  }
  .overview strong {
    color: var(--text);
    font-size: 14px;
  }
  .overview span:last-child {
    margin-left: auto;
  }
  .pending {
    color: var(--moon);
  }
  .pending::before {
    content: '●';
    font-size: 9px;
    margin-right: 7px;
  }
  .files-card {
    min-height: 0;
    overflow: auto;
    padding: 2px 4px;
    margin-bottom: 12px;
  }
  summary {
    padding: 8px 6px;
    cursor: pointer;
    list-style: none;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary:hover {
    color: var(--text);
  }
  summary :global(svg:first-child) {
    width: 12px;
  }
  details[open] summary :global(svg:first-child) {
    transform: rotate(90deg);
  }
  ul {
    list-style: none;
    padding: 0 0 0 10px;
    margin: 0;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .file-row {
    justify-content: flex-start;
    gap: 8px;
    width: 100%;
    min-height: 32px;
    padding: 5px 8px;
    text-align: left;
    background: none;
    color: var(--text);
    font-weight: 500;
    font-size: 13px;
    border-radius: 8px;
  }
  .file-row:hover {
    background: color-mix(in srgb, var(--raise) 65%, transparent);
    color: var(--text);
    filter: none;
  }
  .file-row[aria-current='true'] {
    background: color-mix(in srgb, var(--accent) 13%, transparent);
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
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pill-done {
    flex: none;
    gap: 4px;
    font-size: 11px;
    color: var(--add);
  }
  .pill-done :global(svg) {
    width: 13px;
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
    padding: 12px;
    background: var(--surface);
    border-bottom: 1px solid var(--line);
    flex: none;
  }
  .identity {
    flex: 1 1 155px;
    min-width: 0;
  }
  .filename {
    font-size: 14px;
  }
  .filename .path {
    flex: 0 1 auto;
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
    min-height: 30px;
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
