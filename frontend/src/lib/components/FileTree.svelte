<script module lang="ts">
  const EXPANDED_LIMIT = 30;
  // What was left open in each session's tree, while the app runs.
  const expanded = new Map<string, Set<string>>();
  function rememberExpanded(id: string, set: Set<string>) {
    expanded.delete(id);
    expanded.set(id, set);
    if (expanded.size > EXPANDED_LIMIT) {
      const oldest = expanded.keys().next().value;
      if (oldest !== undefined) expanded.delete(oldest);
    }
  }
</script>

<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import type { Entry } from '../../../bindings/luna/internal/services';
  import { onAgentAction } from '../agentactions.ts';
  import { editKey } from '../edits.ts';
  import { badName, inside, isProtected, movedPath, parentOf, under } from '../files.ts';
  import { follow, forget, sameFolder, unsavedUnder } from '../organize.ts';
  import { pointerDrag } from '../pointerdrag.svelte.ts';
  import { app, openFile } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import EntryMenu, { type Action } from './EntryMenu.svelte';
  import Icon from './Icon.svelte';
  import MoveDialog from './MoveDialog.svelte';
  import NameField from './NameField.svelte';

  // The parent recreates this component for each session.
  let {
    session,
    project,
    showIgnored = $bindable(false),
    oncreated,
  }: {
    session: Session;
    project: string;
    showIgnored: boolean;
    oncreated: (path: string) => void;
  } = $props();

  const id = untrack(() => session.id);
  const open = new SvelteSet(expanded.get(id));
  const folders = new SvelteMap<string, Entry[]>(); // the content of each open one
  let failure = $state('');

  // A name being typed: of a new item in the folder `at`, or a new one for `at`.
  let naming = $state.raw<{ at: string; isNew: boolean; dir: boolean; error: string } | null>(null);
  let menu = $state.raw<{ entry: Entry; x: number; y: number } | null>(null);
  let trashing = $state.raw<Entry | null>(null);
  let moving = $state.raw<{ path: string; folders: string[] } | null>(null);

  const busy = $derived(
    sameFolder(session.worktree).some((s) => ['running', 'waiting_approval'].includes(s.status)),
  );

  async function attempt(action: () => Promise<unknown>) {
    try {
      await action();
      failure = '';
    } catch (error) {
      failure = errorText(error);
    }
  }

  let refreshSeq = 0;

  async function load(dir: string, seq = refreshSeq) {
    const entries = (await Sessions.Browse(id, dir, showIgnored)) ?? [];
    if (seq === refreshSeq) folders.set(dir, entries);
  }

  const refresh = () =>
    attempt(async () => {
      const mine = ++refreshSeq;
      await load('', mine);
      // A folder that is gone is just closed.
      await Promise.allSettled(
        [...open].map((dir) =>
          load(dir, mine).catch(() => {
            if (mine === refreshSeq) open.delete(dir);
          }),
        ),
      );
    });

  const remember = () => rememberExpanded(id, new Set(open));

  async function expand(dir: string) {
    open.add(dir);
    remember();
    await load(dir);
  }

  function toggle(dir: string) {
    if (open.delete(dir)) remember();
    else void attempt(() => expand(dir));
  }

  async function create(at: string, dir: boolean) {
    if (at) await attempt(() => expand(at));
    naming = { at, isNew: true, dir, error: '' };
  }

  async function move(from: string, to: string) {
    await Sessions.Move(id, from, to);
    follow(session.worktree, from, to);
    for (const path of Array.from(open)) {
      if (!under(path, from)) continue;
      open.delete(path);
      open.add(movedPath(path, from, to));
    }
    remember();
  }

  const moveInto = (from: string, folder: string) =>
    attempt(async () => {
      await move(from, inside(folder, from.slice(from.lastIndexOf('/') + 1)));
      await refresh();
    });

  async function submit(name: string) {
    const item = naming;
    if (!item) return;
    if (!name) return void (naming = null);
    if (badName(name)) return void (naming = { ...item, error: texts.errors.bad_name });
    const path = inside(item.isNew ? item.at : parentOf(item.at), name);
    try {
      if (item.isNew) await Sessions.NewEntry(id, path, item.dir);
      else await move(item.at, path);
    } catch (error) {
      naming = { ...item, error: errorText(error) };
      return;
    }
    naming = null;
    await refresh();
    if (item.isNew && !item.dir) {
      oncreated(path);
      openFile(id, path);
    }
  }

  function pick(action: Action, entry: Entry) {
    menu = null;
    const { path, dir } = entry;
    if (action === 'newFile') void create(path, false);
    else if (action === 'newFolder') void create(path, true);
    else if (action === 'rename') naming = { at: path, isNew: false, dir, error: '' };
    else if (action === 'delete') trashing = entry;
    else
      void attempt(async () => {
        moving = { path, folders: (await Sessions.Folders(id)) ?? [] };
      });
  }

  function trash(entry: Entry) {
    trashing = null;
    void attempt(async () => {
      await Sessions.Trash(id, entry.path);
      forget(session.worktree, entry.path);
      await refresh();
    });
  }

  function ask(event: MouseEvent, entry: Entry) {
    if (isProtected(entry.path)) return;
    event.preventDefault();
    const button = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const pointer = event.type === 'contextmenu' && event.clientX > 0;
    menu = {
      entry,
      x: pointer ? event.clientX : button.right - 190,
      y: pointer ? event.clientY : button.bottom,
    };
  }

  function onkeydown(event: KeyboardEvent, entry: Entry) {
    if (isProtected(entry.path)) return;
    if (event.key === 'F2') pick('rename', entry);
    if (event.key === 'Delete') pick('delete', entry);
  }

  // A folder cannot go into itself, nor to where it already is.
  const drag = pointerDrag(
    (from, folder) => !under(folder, from) && parentOf(from) !== folder,
    (from, folder) => void moveInto(from, folder),
  );

  // Also when the conversation moves to a copy, which is another folder.
  $effect(() => {
    void [showIgnored, session.branch, session.status];
    untrack(() => void refresh());
  });

  onMount(() => onAgentAction(id, () => void refresh()));
</script>

{#snippet field(at: string, depth: number)}
  {#if naming && naming.isNew && naming.at === at}
    <NameField
      value=""
      dir={naming.dir}
      {depth}
      error={naming.error}
      onsubmit={submit}
      oncancel={() => (naming = null)}
    />
  {/if}
{/snippet}

{#snippet tree(dir: string, depth: number)}
  {@render field(dir, depth)}
  {const list = $derived(folders.get(dir) ?? [])}
  {#each list as entry (entry.path)}
    {#if naming && !naming.isNew && naming.at === entry.path}
      <NameField
        value={entry.name}
        dir={entry.dir}
        {depth}
        error={naming.error}
        onsubmit={submit}
        oncancel={() => (naming = null)}
      />
    {:else}
      <div
        class={[
          'row',
          {
            on: menu?.entry.path === entry.path,
            drop: drag.over === entry.path,
            dragging: drag.from === entry.path,
          },
        ]}
        role="presentation"
        data-folder={entry.dir && !isProtected(entry.path) ? entry.path : undefined}
        onpointerdown={(event) => !isProtected(entry.path) && drag.start(event, entry.path)}
        oncontextmenu={(event) => ask(event, entry)}
      >
        <button
          class={['entry', { ignored: entry.ignored }]}
          style:padding-left={`${8 + depth * 18}px`}
          aria-expanded={entry.dir ? open.has(entry.path) : undefined}
          title={entry.path}
          onclick={() => (entry.dir ? toggle(entry.path) : openFile(id, entry.path))}
          onkeydown={(event) => onkeydown(event, entry)}
        >
          <Icon name={entry.dir ? (open.has(entry.path) ? 'down' : 'folder') : 'file'} />
          <span>{entry.name}</span>
          {#if app.edits[editKey(id, entry.path)]}
            <i class="dot" title={texts.unsaved}></i>
          {/if}
        </button>
        {#if !isProtected(entry.path)}
          <button
            class="quiet more"
            aria-haspopup="menu"
            aria-label={texts.itemActions(entry.name)}
            onclick={(event) => ask(event, entry)}
          >
            <Icon name="more" />
          </button>
        {/if}
      </div>
    {/if}
    {#if entry.dir && open.has(entry.path)}
      {@render tree(entry.path, depth + 1)}
    {/if}
  {/each}
  {#if list.at(-1)?.truncated}
    <div class="truncated" style:padding-left={`${8 + depth * 18}px`}>
      Mostrando os primeiros 2.000 itens
    </div>
  {/if}
{/snippet}

<svelte:window
  onpointermove={drag.onpointermove}
  onpointerup={drag.onpointerup}
  onpointercancel={drag.onpointercancel}
  onkeydown={drag.onkeydown}
/>

<div class="head">
  <span class="name">{project}</span>
  <button
    class="quiet icon"
    aria-label={texts.newFile}
    title={texts.newFile}
    onclick={() => create('', false)}
  >
    <Icon name="newFile" />
  </button>
  <button
    class="quiet icon"
    aria-label={texts.newFolder}
    title={texts.newFolder}
    onclick={() => create('', true)}
  >
    <Icon name="newFolder" />
  </button>
  <button
    class="quiet icon"
    aria-pressed={showIgnored}
    aria-label={texts.showIgnored}
    title={texts.showIgnored}
    onclick={() => (showIgnored = !showIgnored)}
  >
    <Icon name="eye" />
  </button>
  <button class="quiet icon" aria-label={texts.refresh} title={texts.refresh} onclick={refresh}>
    <Icon name="refresh" />
  </button>
</div>
{#if failure}<p class="failure" role="alert">{failure}</p>{/if}
{#if folders.get('')?.length === 0 && !naming}
  <p class="empty">{texts.emptyFolder}</p>
{:else}
  <div class="tree">{@render tree('', 0)}</div>
{/if}

{#if menu}
  <EntryMenu
    x={menu.x}
    y={menu.y}
    dir={menu.entry.dir}
    onpick={(action) => menu && pick(action, menu.entry)}
    onclose={() => (menu = null)}
  />
{/if}
{#if trashing}
  <ConfirmDialog
    title={texts.trashTitle(trashing.name)}
    body={trashing.dir ? texts.trashFolderBody : texts.trashBody}
    warnings={[
      ...(unsavedUnder(session.worktree, trashing.path) ? [texts.trashUnsaved] : []),
      ...(busy ? [texts.trashAgent] : []),
    ]}
    confirm={texts.trashConfirm}
    onanswer={(yes) => (yes && trashing ? trash(trashing) : (trashing = null))}
  />
{/if}
{#if moving}
  <MoveDialog
    path={moving.path}
    root={project}
    folders={moving.folders}
    onanswer={(to) => {
      const from = moving?.path;
      moving = null;
      if (from && to !== null) void moveInto(from, to);
    }}
  />
{/if}

<style>
  .head {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 34px;
    flex: none;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    padding-left: 4px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [aria-pressed='true'] {
    color: var(--text);
    background: var(--raise);
  }
  .tree {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
  .row {
    display: flex;
    flex: none;
    align-items: center;
    border-radius: 8px;
    user-select: none;
  }
  .row.dragging {
    opacity: 0.4;
  }
  .row:hover,
  .row.on,
  .row.drop {
    background: var(--raise);
  }
  .row.drop {
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .entry {
    display: flex;
    flex: 1;
    min-width: 0;
    justify-content: flex-start;
    align-items: center;
    gap: 8px;
    min-height: 28px;
    font-weight: 400;
    background: none;
  }
  .entry:hover {
    background: none;
  }
  .entry span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .row :global(svg) {
    width: 14px;
    height: 14px;
    flex: none;
    color: var(--muted);
  }
  .more {
    display: grid;
    place-items: center;
    width: 26px;
    min-height: 28px;
    flex: none;
    padding: 0;
    opacity: 0;
  }
  .row:hover .more,
  .row.on .more,
  .more:focus-visible {
    opacity: 1;
  }
  .ignored {
    opacity: 0.55;
  }
  .truncated {
    padding: 4px 8px;
    font-size: 11.5px;
    color: var(--muted);
  }
  .dot {
    width: 7px;
    height: 7px;
    flex: none;
    margin-left: auto;
    background: var(--accent);
    border-radius: 50%;
  }
  .failure {
    margin: 4px 6px;
    color: var(--error);
  }
  .empty {
    margin: 0;
    padding: 24px 12px;
    color: var(--muted);
    text-align: center;
  }
</style>
