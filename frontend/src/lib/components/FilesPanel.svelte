<script module lang="ts">
  // What was left open in each session's tree, while the app runs.
  const expanded = new Map<string, Set<string>>();
</script>

<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import { Events } from '@wailsio/runtime';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import type { Entry, FileContent } from '../../../bindings/luna/internal/services';
  import { linkTarget } from '../files.ts';
  import { setFileLinks } from '../filelinks.ts';
  import { app, openFile } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';
  import Icon from './Icon.svelte';
  import Markdown from './Markdown.svelte';

  // The parent recreates this component for each session.
  let { session, project }: { session: Session; project: string } = $props();

  const id = untrack(() => session.id);
  const open = new SvelteSet(expanded.get(id));
  const folders = new SvelteMap<string, Entry[]>(); // the content of each open one
  let showIgnored = $state(false);
  let content = $state.raw<FileContent | null>(null);
  let asText = $state(false);
  let failure = $state('');

  const file = $derived(app.openFiles[id] ?? '');
  const slash = $derived(file.lastIndexOf('/') + 1);
  const markdown = $derived(/\.(md|markdown)$/i.test(file));

  // Links inside the file shown.
  setFileLinks({
    mentions: false,
    find: (href) => linkTarget(file, href),
    open: (path) => openFile(id, path),
  });

  async function attempt(action: () => Promise<void>) {
    try {
      await action();
      failure = '';
    } catch (error) {
      failure = errorText(error);
    }
  }

  async function load(dir: string) {
    folders.set(dir, (await Sessions.Browse(id, dir, showIgnored)) ?? []);
  }

  const read = (path: string) =>
    attempt(async () => {
      const next = await Sessions.ReadFile(id, path);
      if (path === file) content = next; // another one may have been opened since
    });

  async function refresh() {
    if (file) await read(file);
    else {
      await attempt(async () => {
        await load('');
        // A folder that is gone is just closed.
        for (const dir of open) await load(dir).catch(() => open.delete(dir));
      });
    }
  }

  function toggle(dir: string) {
    if (!open.delete(dir)) {
      open.add(dir);
      void attempt(() => load(dir));
    }
    expanded.set(id, new Set(open));
  }

  // Also when the conversation moves to a copy, which is another folder.
  $effect(() => {
    void [file, showIgnored, session.branch, session.status];
    untrack(() => void refresh());
  });

  $effect(() => {
    void file;
    content = null;
    asText = false;
  });

  onMount(() => {
    let timer = 0;
    // What the agent does may create or change files.
    const off = Events.On('session.item', ({ data }) => {
      if (data.sessionId !== id || data.item.type !== 'tool' || data.item.status !== 'completed') {
        return;
      }
      timer ||= window.setTimeout(() => {
        timer = 0;
        void refresh();
      }, 1000);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  });
</script>

{#snippet tree(dir: string, depth: number)}
  {#each folders.get(dir) ?? [] as entry (entry.path)}
    <button
      class={['entry', { ignored: entry.ignored }]}
      style:padding-left={`${8 + depth * 18}px`}
      aria-expanded={entry.dir ? open.has(entry.path) : undefined}
      title={entry.path}
      onclick={() => (entry.dir ? toggle(entry.path) : openFile(id, entry.path))}
    >
      <Icon name={entry.dir ? (open.has(entry.path) ? 'down' : 'folder') : 'file'} />
      <span>{entry.name}</span>
    </button>
    {#if entry.dir && open.has(entry.path)}
      {@render tree(entry.path, depth + 1)}
    {/if}
  {/each}
{/snippet}

<div class="files">
  <div class="head">
    {#if file}
      <button
        class="quiet icon"
        aria-label={texts.backToTree}
        title={texts.backToTree}
        onclick={() => openFile(id, '')}
      >
        <Icon name="left" />
      </button>
      <span class="name" title={file}>
        <small>{file.slice(0, slash)}</small>{file.slice(slash)}
      </span>
      {#if markdown && content?.kind === 'text'}
        <button
          class="quiet icon"
          aria-pressed={asText}
          aria-label={texts.asText}
          title={texts.asText}
          onclick={() => (asText = !asText)}
        >
          <Icon name="code" />
        </button>
      {/if}
      <button
        class="quiet icon"
        aria-label={texts.openEditor}
        title={texts.openEditor}
        disabled={content?.kind === 'gone'}
        onclick={() => attempt(() => Sessions.EditFile(id, file))}
      >
        <Icon name="external" />
      </button>
    {:else}
      <span class="name">{project}</span>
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
    {/if}
  </div>
  {#if failure}<p class="note danger" role="alert">{failure}</p>{/if}
  {#if !file}
    {#if folders.get('')?.length === 0}
      <p class="note">{texts.emptyFolder}</p>
    {:else}
      <div class="body tree">{@render tree('', 0)}</div>
    {/if}
  {:else if content?.kind === 'gone'}
    <div class="note">
      <p>{texts.fileGone}</p>
      <button onclick={() => openFile(id, '')}>{texts.backToTree}</button>
    </div>
  {:else if content?.kind === 'binary'}
    <div class="note">
      <p>{texts.fileBinary}</p>
      <button onclick={() => attempt(() => Sessions.EditFile(id, file))}>{texts.openEditor}</button>
    </div>
  {:else if content?.kind === 'image'}
    <div class="body"><img src={content.data} alt={file} /></div>
  {:else if content}
    <!-- What is in the file is shown as text or as elements, never as HTML. -->
    <div class="body">
      {#if markdown && !asText}
        <Markdown text={content.text} />
      {:else}
        <pre>{content.text}</pre>
      {/if}
    </div>
  {/if}
</div>

<style>
  .files {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    padding-bottom: 8px;
  }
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
  small {
    font-size: inherit;
    font-weight: 400;
    color: var(--muted);
  }
  [aria-pressed='true'] {
    color: var(--text);
    background: var(--raise);
  }
  .body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 4px 6px;
  }
  .tree {
    display: flex;
    flex-direction: column;
    padding: 0;
  }
  .entry {
    display: flex;
    flex: none;
    justify-content: flex-start;
    align-items: center;
    gap: 8px;
    min-height: 28px;
    font-weight: 400;
    background: none;
  }
  .entry:hover {
    background: var(--raise);
  }
  .entry span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .entry :global(svg) {
    width: 14px;
    height: 14px;
    flex: none;
    color: var(--muted);
  }
  .ignored {
    opacity: 0.55;
  }
  img {
    max-width: 100%;
  }
  pre {
    margin: 0;
    font-family: ui-monospace, 'JetBrains Mono', 'DejaVu Sans Mono', monospace;
    font-size: 12px;
    line-height: 1.6;
    user-select: text;
  }
  .note {
    display: grid;
    gap: 10px;
    justify-items: center;
    margin: 0;
    padding: 24px 12px;
    color: var(--muted);
    text-align: center;
  }
  .note p {
    margin: 0;
  }
  .danger {
    color: var(--error);
  }
</style>
