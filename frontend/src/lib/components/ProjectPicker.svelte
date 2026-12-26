<script lang="ts">
  import type { Session } from '../../../bindings/luna/internal/core';
  import { currentKey, openNextAs } from '../grid.svelte.ts';
  import { byRecentUse, matching, noProject } from '../projects.ts';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { pluginDriverName } from '../plugins/plugins.svelte.ts';
  import Icon from './Icon.svelte';
  import Switch from './Switch.svelte';

  // Where a new session goes: a saved project, none, or a folder to open. Adding
  // a pane also offers the sessions that exist.
  let {
    onpick,
    onopen,
    onsession,
  }: {
    onpick: (projectId: string) => void;
    onopen: () => void;
    onsession: (id: string) => void;
  } = $props();

  let dialog: HTMLDialogElement;
  let list = $state<HTMLDivElement>();
  let query = $state('');
  let at = $state(0);

  const found = $derived(matching(byRecentUse(app.projects, app.sessions), query));
  const sessions = $derived(
    app.adding
      ? app.sessions.filter(
          (s) =>
            !s.archivedAt &&
            !app.panes.includes(s.id) &&
            (app.panes.length || s.id !== currentKey()) &&
            s.title.toLowerCase().includes(query.trim().toLowerCase()),
        )
      : [],
  );
  // What the arrows walk, in the order on screen.
  const open = $derived([
    ...sessions.map((s) => ({ key: s.id, run: () => onsession(s.id) })),
    ...found.filter((p) => !p.missing).map((p) => ({ key: p.id, run: () => onpick(p.id) })),
  ]);
  const about = (s: Session) =>
    `${
      texts.agentKind[s.agentId as keyof typeof texts.agentKind] ||
      pluginDriverName(s.agentId) ||
      s.agentId
    } · ${app.projects.find((p) => p.id === s.projectId)?.name ?? texts.noProject}`;

  $effect(() => {
    if (app.picking) {
      query = '';
      at = 0;
      dialog.showModal();
    } else dialog.close();
  });

  const close = () => (app.picking = false);

  function choose(action: () => void) {
    close();
    action();
  }

  // The arrows move in the list while the search keeps the focus.
  function onkeydown(event: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      at = (at + step + open.length) % (open.length || 1);
      list?.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && open[at]) {
      event.preventDefault();
      choose(open[at].run);
    }
  }
</script>

<!-- A click on the dialog itself is a click outside its contents. -->
<dialog
  bind:this={dialog}
  aria-label={app.adding ? texts.addPane : texts.chooseProject}
  onclose={close}
  onclick={(event) => event.target === dialog && close()}
>
  <div class="body">
    <header>
      <h2>{app.adding ? texts.addPane : texts.newSession}</h2>
      <span>{texts.openInTerminal}</span>
      <Switch
        label={texts.openInTerminal}
        checked={app.openAs === 'term'}
        onclick={() => openNextAs(app.openAs === 'term' ? 'chat' : 'term')}
      />
    </header>
    <!-- svelte-ignore a11y_autofocus -->
    <input
      type="search"
      autofocus
      autocomplete="off"
      aria-label={app.adding ? texts.searchPane : texts.searchProject}
      placeholder={app.adding ? texts.searchPane : texts.searchProject}
      bind:value={query}
      oninput={() => (at = 0)}
      {onkeydown}
    />
    <div class="list" bind:this={list}>
      {#if sessions.length}
        <p class="group">{texts.existingSession}</p>
        {#each sessions as session (session.id)}
          <button
            class={['opt', 'quiet', { sel: session.id === open[at]?.key }]}
            onclick={() => choose(() => onsession(session.id))}
          >
            <Icon name="chat" />
            <span>{session.title}<small>{about(session)}</small></span>
          </button>
        {/each}
      {/if}
      {#if app.adding}<p class="group">{texts.newSessionAt}</p>{/if}
      {#each found as project (project.id)}
        <button
          class={['opt', 'quiet', { sel: project.id === open[at]?.key }]}
          disabled={project.missing}
          onclick={() => choose(() => onpick(project.id))}
        >
          <Icon name="folder" />
          <span>
            {project.name}
            <small>{project.missing ? texts.missingAt(project.path) : project.path}</small>
          </span>
        </button>
      {:else}
        <p>{app.projects.length ? texts.noProjectFound : texts.noProjectSaved}</p>
      {/each}
    </div>
    <hr />
    <button class="opt quiet" onclick={() => choose(() => onpick(noProject))}>
      <Icon name="plus" />
      <span>{texts.noProject}<small>{texts.noProjectHint}</small></span>
    </button>
    <button class="opt quiet" onclick={() => choose(onopen)}>
      <Icon name="folder" />
      <span>{texts.openProject}<small>{texts.openProjectHint}</small></span>
    </button>
  </div>
</dialog>

<style>
  dialog {
    width: 460px;
    max-width: 94vw;
    padding: 0;
  }
  .body {
    padding: 14px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 2px 6px 8px;
    color: var(--muted);
    font-size: 12px;
  }
  h2 {
    flex: 1;
    color: var(--text);
    font-size: 16px;
    font-weight: 600;
  }
  input {
    width: 100%;
    margin-bottom: 8px;
  }
  .list {
    display: grid;
    gap: 2px;
    max-height: 300px;
    overflow: auto;
  }
  .opt {
    display: flex;
    justify-content: flex-start;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    padding: 6px 10px;
    text-align: left;
    font-weight: 400;
    color: var(--text);
  }
  .opt.sel {
    background: var(--raise);
  }
  .opt span {
    min-width: 0;
  }
  small {
    display: block;
    overflow: hidden;
    color: var(--muted);
    font-size: 11.5px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  hr {
    margin: 8px 6px;
    border: 0;
    border-top: 1px solid var(--line);
  }
  p {
    padding: 14px 10px;
    color: var(--muted);
    font-size: 12px;
  }
  .group {
    padding: 6px 10px 2px;
  }
</style>
