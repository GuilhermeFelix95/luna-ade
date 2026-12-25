<script lang="ts">
  import { tick } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Project, Session } from '../../../bindings/luna/internal/core';
  import panther from '../pantera.svg';
  import { luna } from '../selfupdate.svelte.ts';
  import { show, startNew } from '../grid.svelte.ts';
  import { projectless } from '../projects.ts';
  import { app, attempt, reload, saveLayout } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';
  import Moon from './Moon.svelte';
  import ProjectIcon from './ProjectIcon.svelte';

  let {
    onaddsession,
    onsearch,
    onremove,
    onarchive,
    ondelete,
  }: {
    onaddsession: () => void;
    onsearch: () => void;
    onremove: (project: Project) => void;
    onarchive: (session: Session) => void;
    ondelete: (session: Session) => void;
  } = $props();

  // The session whose name is being edited, and the name so far.
  let renaming = $state('');
  let name = $state('');
  let field = $state<HTMLInputElement>();

  async function rename(session: Session) {
    renaming = session.id;
    name = session.title;
    await tick();
    field?.select();
  }

  function save(id: string) {
    if (renaming !== id) return; // Escape already gave up
    renaming = '';
    const title = name.trim();
    if (!title) return;
    void attempt(async () => {
      await Sessions.Rename(id, title);
      await reload();
    });
  }

  const sessionsByProject = $derived.by(() => {
    const byProject = new Map<string, Session[]>();
    for (const s of app.sessions) {
      if (!app.showArchived && s.archivedAt) continue;
      let list = byProject.get(s.projectId);
      if (!list) {
        list = [];
        byProject.set(s.projectId, list);
      }
      list.push(s);
    }
    for (const list of byProject.values()) {
      list.sort((a, b) => {
        const pa = a.pinnedAt > 0 ? 1 : 0;
        const pb = b.pinnedAt > 0 ? 1 : 0;
        if (pa !== pb) return pb - pa;
        if (pa && a.pinnedAt !== b.pinnedAt) return b.pinnedAt - a.pinnedAt;
        return 0;
      });
    }
    return byProject;
  });

  function togglePin(session: Session) {
    void attempt(async () => {
      await Sessions.Pin(session.id, !(session.pinnedAt > 0));
      await reload();
    });
  }
  const sessionsOf = (id: string) => sessionsByProject.get(id) ?? [];
  // Sessions with no project are a group of their own, at the end.
  const groups = $derived(
    sessionsOf('').length ? [...app.projects, projectless('', texts.noProject)] : app.projects,
  );
  const open = (id: string) => show(id);
  const label = (status: string) => texts.status[status as keyof typeof texts.status] ?? status;
</script>

<nav data-luna="sidebar" class={{ collapsed: app.projectsCollapsed }}>
  <div class="brand">
    <img data-luna="logo" src={panther} alt="" width="22" height="22" />
    {#if !app.projectsCollapsed}
      <h1>Luna</h1>
    {/if}
    {#if luna.dev}<span class="dev">DEV</span>{/if}
    <button
      class="quiet icon toggle"
      aria-label={app.projectsCollapsed ? texts.showProjects : texts.collapseProjects}
      title={app.projectsCollapsed ? texts.showProjects : texts.collapseProjects}
      onclick={() => {
        app.projectsCollapsed = !app.projectsCollapsed;
        saveLayout();
      }}
    >
      <Icon name={app.projectsCollapsed ? 'right' : 'left'} />
    </button>
  </div>
  <button class="new" title={texts.newSession} aria-label={texts.newSession} onclick={onaddsession}>
    <Icon name="plus" />
    {#if !app.projectsCollapsed}{texts.newSession}{/if}
  </button>
  <div class="tree">
    {#each groups as project (project.id)}
      {#if !app.projectsCollapsed}
        <div class="project">
          <span title={project.path}>{project.name}</span>
          {#if project.id}
            <span class="tools">
              <button
                class="quiet icon"
                aria-label={texts.newSessionIn(project.name)}
                title={texts.newSessionIn(project.name)}
                onclick={() => startNew(project.id)}
              >
                <Icon name="plus" />
              </button>
              <button
                class="quiet icon"
                aria-label={texts.removeProject(project.name)}
                title={texts.removeProject(project.name)}
                onclick={() => onremove(project)}
              >
                <Icon name="close" />
              </button>
            </span>
          {/if}
        </div>
        {#if project.missing}<p class="missing">{texts.missingFolder}</p>{/if}
      {/if}
      {#each sessionsOf(project.id) as session (session.id)}
        {#if renaming === session.id && !app.projectsCollapsed}
          <input
            class="rename"
            aria-label={texts.sessionName}
            maxlength="80"
            bind:this={field}
            bind:value={name}
            onblur={() => save(session.id)}
            onkeydown={(event) => {
              if (event.key === 'Enter') save(session.id);
              if (event.key === 'Escape') renaming = '';
            }}
          />
        {:else}
          <div class="item">
            <button
              class={['session', 'quiet', { archived: session.archivedAt }]}
              aria-current={!app.newIn && session.id === app.selected}
              aria-label={
                app.projectsCollapsed ? `${session.title}, ${label(session.status)}` : undefined
              }
              title={
                app.projectsCollapsed ? `${session.title}, ${label(session.status)}` : session.title
              }
              onclick={() => open(session.id)}
            >
              <span class="mark">
                <ProjectIcon {project} />
                <!-- Collapsed there is no status text: the moon stays, in a corner. -->
                {#if app.projectsCollapsed}
                  <span class="badge"><Moon status={session.status} live /></span>
                {/if}
              </span>
              {#if !app.projectsCollapsed}
                <span class="name">
                  <span class={['title', { pinned: session.pinnedAt > 0 }]}>
                    {#if session.pinnedAt > 0}
                      <span class="pin-mark" aria-label={texts.pin}><Icon name="pin" /></span>
                    {/if}{session.title}
                  </span>
                  <small class={{ waiting: session.status === 'waiting_approval' }}>
                    <Moon status={session.status} live />
                    {label(session.status)}
                  </small>
                </span>
              {/if}
            </button>
            {#if !app.projectsCollapsed}
              <span class="actions">
                <button
                  class="quiet icon"
                  aria-pressed={session.pinnedAt > 0}
                  aria-label={session.pinnedAt > 0 ? texts.unpin : texts.pin}
                  title={session.pinnedAt > 0 ? texts.unpin : texts.pin}
                  onclick={() => togglePin(session)}
                >
                  <Icon name="pin" />
                </button>
                <button
                  class="quiet icon"
                  aria-label={texts.rename}
                  title={texts.rename}
                  onclick={() => rename(session)}
                >
                  <Icon name="pencil" />
                </button>
                <button
                  class="quiet icon"
                  aria-label={session.archivedAt ? texts.unarchive : texts.archive}
                  title={session.archivedAt ? texts.unarchive : texts.archive}
                  onclick={() => onarchive(session)}
                >
                  <Icon name="archive" />
                </button>
                <button
                  class="quiet icon"
                  aria-label={texts.delete}
                  title={texts.delete}
                  onclick={() => ondelete(session)}
                >
                  <Icon name="trash" />
                </button>
              </span>
            {/if}
          </div>
        {/if}
      {/each}
    {/each}
  </div>
  <div class="foot">
    <button
      class="quiet icon"
      title={texts.searchSessions}
      aria-label={texts.searchSessions}
      onclick={onsearch}
    >
      <Icon name="search" />
    </button>
    <button
      class="quiet icon"
      title={texts.usage}
      aria-label={texts.usage}
      onclick={() => (app.usageOpen = true)}
    >
      <Icon name="gauge" />
    </button>
    <button
      class="quiet icon archive"
      aria-pressed={app.showArchived}
      title={texts.showArchived}
      aria-label={texts.showArchived}
      onclick={() => (app.showArchived = !app.showArchived)}
    >
      <Icon name="archive" />
    </button>
    <button
      class="quiet icon"
      title={texts.settings}
      aria-label={texts.settings}
      onclick={() => (app.settingsOpen = true)}
    >
      <Icon name="settings" />
    </button>
  </div>
</nav>

<style>
  nav {
    width: 232px;
    overflow: hidden;
    transition: width var(--slide);
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    padding: 8px 10px 0;
  }
  /* The contents keep their final width while the bar moves: nothing rewraps. */
  nav > * {
    animation: appear var(--slide);
  }
  nav:not(.collapsed) > * {
    min-width: 212px;
  }
  .collapsed > * {
    animation-name: appear-again;
  }
  /* The same amber of the icon, in both themes. */
  .dev {
    background: #f3c56b;
    color: #151820;
    font-size: 10px;
    font-weight: 700;
    border-radius: 4px;
    padding: 1px 6px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 36px;
    flex: none;
    padding-left: 8px;
  }
  h1 {
    font-size: 15px;
    letter-spacing: -0.01em;
  }
  .toggle {
    margin-left: auto;
  }
  .new {
    justify-content: flex-start;
    flex: none;
    min-height: 34px;
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .tree {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
  .project {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 14px 0 4px;
    padding-left: 8px;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }
  .project > span:first-child {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .tools {
    display: flex;
    opacity: 0;
    transition: opacity 0.12s;
  }
  .project:hover .tools,
  .project:focus-within .tools {
    opacity: 1;
  }
  .tools button {
    width: 22px;
    min-height: 22px;
  }
  .tools :global(svg) {
    width: 13px;
    height: 13px;
  }
  .missing {
    padding-left: 8px;
    color: var(--error);
  }
  .session {
    display: flex;
    align-items: flex-start;
    justify-content: flex-start;
    gap: 10px;
    width: 100%;
    margin-top: 1px;
    padding: 7px 8px;
    text-align: left;
    font-weight: 400;
  }
  button.session,
  button.session:hover {
    color: var(--text);
  }
  button.session[aria-current='true'] {
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .name {
    flex: 1;
    min-width: 0;
  }
  /* The actions cover the end of the first line, which is cut before them. */
  .item {
    position: relative;
  }
  .actions {
    position: absolute;
    top: 4px;
    right: 4px;
    display: flex;
    background: var(--surface);
    border-radius: 8px;
    box-shadow: 0 0 0 1px var(--line);
    opacity: 0;
    pointer-events: none;
  }
  .item:hover .actions,
  .item:has(:focus-visible) .actions {
    opacity: 1;
    pointer-events: auto;
  }
  .actions button {
    width: 26px;
    min-height: 26px;
  }
  .actions :global(svg) {
    width: 14px;
    height: 14px;
  }
  .item:hover .title,
  .item:has(:focus-visible) .title {
    padding-right: 100px;
  }
  .pin-mark {
    display: inline-flex;
    vertical-align: -2px;
    margin-right: 4px;
    color: var(--accent);
  }
  .pin-mark :global(svg) {
    width: 12px;
    height: 12px;
  }
  .actions button[aria-pressed='true'] {
    color: var(--accent);
  }
  .title {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rename {
    width: 100%;
    margin-top: 1px;
  }
  .archived {
    opacity: 0.6;
  }
  small {
    display: flex;
    align-items: center;
    gap: 5px;
    color: var(--muted);
    font-size: 11.5px;
  }
  small :global(.moon) {
    width: 12px;
    height: 12px;
    margin: 0;
  }
  small.waiting {
    color: var(--moon);
  }
  .mark {
    position: relative;
    flex: none;
    margin-top: 2px;
  }
  .badge {
    position: absolute;
    right: -6px;
    bottom: -5px;
    display: flex;
    background: var(--canvas);
    border-radius: 50%;
    padding: 1px;
  }
  .badge :global(.moon) {
    width: 10px;
    height: 10px;
    margin: 0;
  }
  .collapsed .mark {
    margin-top: 0;
  }
  .archive[aria-pressed='true'] {
    background: var(--raise);
    color: var(--accent);
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .collapsed {
    width: 52px;
    padding: 8px 8px 0;
  }
  .collapsed .brand {
    flex-direction: column;
    justify-content: center;
    gap: 6px;
    height: auto;
    padding: 0;
  }
  .collapsed .toggle {
    margin: 0;
  }
  .collapsed .new {
    justify-content: center;
    padding: 0;
  }
  .collapsed .session {
    justify-content: center;
    padding: 9px 0;
  }
  .collapsed .foot {
    flex-direction: column;
  }
</style>
