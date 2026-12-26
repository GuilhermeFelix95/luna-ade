<script lang="ts">
  import { onMount, tick } from 'svelte';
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
  let collapsedProjects = $state<Record<string, boolean>>({});
  let nowSec = $state(Math.floor(Date.now() / 1000));

  onMount(() => {
    const timer = setInterval(() => (nowSec = Math.floor(Date.now() / 1000)), 60_000);
    return () => clearInterval(timer);
  });

  function age(updatedAt: number): string {
    if (!updatedAt) return '';
    const diff = Math.max(0, nowSec - updatedAt);
    if (diff < 60) return 'agora';
    if (diff < 3600) return `${Math.floor(diff / 60)}m`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
    return `${Math.floor(diff / 86400)}d`;
  }

  function agentLabel(agentId: string): string {
    if (agentId.startsWith('claude')) return 'Claude';
    if (agentId.startsWith('codex')) return 'Codex';
    if (agentId.startsWith('opencode')) return 'OpenCode';
    if (agentId.startsWith('antigravity')) return 'Agy';
    if (agentId === 'luna-native') return 'Luna';
    return agentId;
  }

  function toggleProject(id: string) {
    collapsedProjects[id] = !collapsedProjects[id];
  }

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
    <span class="logo-box">
      <img data-luna="logo" src={panther} alt="" width="22" height="22" />
    </span>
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
  {#if app.projectsCollapsed}<div class="sep-line" aria-hidden="true"></div>{/if}
  <button class="new" title={texts.newSession} aria-label={texts.newSession} onclick={onaddsession}>
    <Icon name="plus" />
    {#if !app.projectsCollapsed}{texts.newSession}{/if}
  </button>
  <div class="tree">
    {#each groups as project (project.id)}
      {const list = $derived(sessionsOf(project.id))}
      {const isCollapsed = $derived(!app.projectsCollapsed && !!collapsedProjects[project.id])}
      {#if !app.projectsCollapsed}
        <div class="project">
          <button
            class="quiet project-toggle"
            aria-expanded={!isCollapsed}
            title={project.path}
            onclick={() => toggleProject(project.id)}
          >
            <Icon name={isCollapsed ? 'right' : 'down'} />
            <span class="project-name">{project.name}</span>
          </button>
          <span class="project-right">
            <span class="count">{list.length}</span>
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
          </span>
        </div>
        {#if project.missing}<p class="missing">{texts.missingFolder}</p>{/if}
      {/if}
      {#if !isCollapsed && list.length}
        <div class={{ threads: !app.projectsCollapsed }}>
          {#each list as session (session.id)}
            {#if renaming === session.id && !app.projectsCollapsed}
              <div class="item">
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
              </div>
            {:else}
              <div class="item">
                <button
                  class={['session', 'quiet', { archived: session.archivedAt }]}
                  aria-current={!app.newIn && session.id === app.selected}
                  aria-label={
                    app.projectsCollapsed ? `${session.title}, ${label(session.status)}` : undefined
                  }
                  title={
                    app.projectsCollapsed
                      ? `${session.title}, ${label(session.status)}`
                      : session.branch
                        ? `${session.title} (${session.branch})`
                        : session.title
                  }
                  onclick={() => open(session.id)}
                >
                  {#if app.projectsCollapsed}
                    <span class="mark">
                      <ProjectIcon {project} />
                      <span class="badge"><Moon status={session.status} live /></span>
                    </span>
                  {:else}
                    <span class="top-row">
                      <span class="mark"><ProjectIcon {project} /></span>
                      <span class="title">{session.title}</span>
                      {#if session.pinnedAt > 0}
                        <span class="pin-mark" aria-label={texts.pin}><Icon name="pin" /></span>
                      {/if}
                      <span
                        class={['status-dot', { waiting: session.status === 'waiting_approval' }]}
                      >
                        <Moon status={session.status} live />
                      </span>
                    </span>
                    <span class="meta-row">
                      <span class="meta-left">
                        {#if session.branch}
                          <Icon name="branch" />
                          <span class="branch">{session.branch}</span>
                        {:else}
                          <span class="state-label">{label(session.status)}</span>
                        {/if}
                        {#if session.updatedAt}
                          <span class="sep">·</span>
                          <span class="age">{age(session.updatedAt)}</span>
                        {/if}
                      </span>
                      <span class="agent-pill">{agentLabel(session.agentId)}</span>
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
        </div>
      {/if}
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
    width: 264px;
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
    min-width: 244px;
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
    gap: 4px;
    margin: 12px 0 4px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--muted);
  }
  .project-toggle {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 4px;
    padding: 3px 4px;
    color: var(--text);
    font-size: 12.5px;
    font-weight: 600;
    border-radius: 6px;
  }
  .project-toggle :global(svg) {
    width: 13px;
    height: 13px;
    color: var(--muted);
    flex: none;
  }
  .project-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .project-right {
    position: relative;
    display: flex;
    align-items: center;
    flex: none;
    padding-right: 4px;
  }
  .count {
    font-size: 11.5px;
    font-weight: 500;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    transition: opacity 0.12s;
  }
  .tools {
    position: absolute;
    right: 0;
    display: flex;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.12s;
  }
  .project:hover .tools,
  .project:focus-within .tools {
    opacity: 1;
    pointer-events: auto;
  }
  .project:hover .count,
  .project:focus-within .count {
    opacity: 0;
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
  .threads {
    position: relative;
    padding-left: 16px;
  }
  .threads > .item {
    position: relative;
    padding: 2px 0;
  }
  /* Curved connector line from the project trunk into each thread card. */
  .threads > .item::before {
    content: '';
    position: absolute;
    left: -9px;
    top: 0;
    width: 9px;
    height: 52%;
    border-left: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
    border-bottom-left-radius: 7px;
    pointer-events: none;
  }
  .threads > .item:not(:last-child)::after {
    content: '';
    position: absolute;
    left: -9px;
    top: 44%;
    bottom: 0;
    border-left: 1px solid var(--line);
    pointer-events: none;
  }
  .session {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: center;
    gap: 5px;
    width: 100%;
    padding: 7px 9px;
    text-align: left;
    font-weight: 400;
    border-radius: 10px;
  }
  button.session,
  button.session:hover {
    color: var(--text);
  }
  button.session[aria-current='true'] {
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .top-row {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }
  .meta-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-width: 0;
    padding-left: 25px;
    font-size: 11px;
    color: var(--muted);
  }
  .meta-left {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    flex: 1;
  }
  .meta-left :global(svg) {
    width: 11.5px;
    height: 11.5px;
    flex: none;
    opacity: 0.8;
  }
  .branch,
  .state-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .branch {
    font-family: ui-monospace, 'JetBrains Mono', monospace;
    font-size: 10.5px;
  }
  .sep,
  .age {
    flex: none;
    font-variant-numeric: tabular-nums;
  }
  .agent-pill {
    flex: none;
    padding: 1px 6px;
    font-size: 10px;
    line-height: 1.4;
    font-weight: 500;
    color: var(--muted);
    background: var(--raise);
    border: 1px solid var(--line);
    border-radius: 999px;
  }
  .status-dot {
    display: flex;
    flex: none;
    margin-left: auto;
  }
  .status-dot :global(.moon) {
    width: 11px;
    height: 11px;
    margin: 0;
  }
  .status-dot.waiting {
    color: var(--moon);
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
    width: 24px;
    min-height: 24px;
  }
  .actions :global(svg) {
    width: 13px;
    height: 13px;
  }
  .item:hover .top-row,
  .item:has(:focus-visible) .top-row {
    padding-right: 92px;
  }
  .pin-mark {
    display: inline-flex;
    flex: none;
    color: var(--accent);
  }
  .pin-mark :global(svg) {
    width: 11.5px;
    height: 11.5px;
  }
  .actions button[aria-pressed='true'] {
    color: var(--accent);
  }
  .title {
    flex: 1;
    min-width: 0;
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12.5px;
    font-weight: 500;
  }
  button.session[aria-current='true'] .title {
    font-weight: 600;
  }
  .rename {
    width: 100%;
    margin-top: 1px;
  }
  .archived {
    opacity: 0.6;
  }
  .mark {
    position: relative;
    display: flex;
    flex: none;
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
  .logo-box {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
  }
  .sep-line {
    width: 24px;
    height: 1px;
    margin: 0 auto;
    background: var(--line);
    flex: none;
  }
  .collapsed {
    width: 60px;
    padding: 10px 6px 8px;
    align-items: center;
    gap: 8px;
  }
  .collapsed .brand {
    flex-direction: column;
    justify-content: center;
    gap: 5px;
    width: 100%;
    height: auto;
    padding: 0;
  }
  .collapsed .logo-box {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: var(--raise);
    border: 1px solid var(--line);
  }
  .collapsed .dev {
    font-size: 9px;
    font-weight: 800;
    letter-spacing: 0.04em;
    padding: 1px 5px;
    line-height: 1.25;
  }
  .collapsed .toggle {
    margin: 0;
    width: 34px;
    min-height: 26px;
    border-radius: 7px;
  }
  .collapsed .new {
    width: 38px;
    min-height: 38px;
    justify-content: center;
    padding: 0;
    border-radius: 10px;
    background: color-mix(in srgb, var(--accent) 16%, var(--raise));
    color: var(--accent);
    border: 1px solid color-mix(in srgb, var(--accent) 28%, transparent);
    box-shadow: none;
  }
  .collapsed .tree {
    width: 100%;
    scrollbar-width: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 2px 0;
  }
  .collapsed .tree::-webkit-scrollbar {
    display: none;
  }
  .collapsed .item {
    display: flex;
    justify-content: center;
    width: 100%;
  }
  .collapsed .session {
    position: relative;
    flex-direction: row;
    align-items: center;
    justify-content: center;
    width: 38px;
    height: 38px;
    min-height: 38px;
    padding: 0;
    border-radius: 10px;
  }
  .collapsed .session[aria-current='true'] {
    background: var(--raise);
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .collapsed .session[aria-current='true']::before {
    content: '';
    position: absolute;
    left: -11px;
    top: 9px;
    bottom: 9px;
    width: 3px;
    border-radius: 0 3px 3px 0;
    background: var(--accent);
  }
  .collapsed .mark {
    width: 24px;
    height: 24px;
    margin: 0;
    display: grid;
    place-items: center;
  }
  .collapsed .mark > :global(img),
  .collapsed .mark > :global(span:not(.badge)) {
    width: 24px;
    height: 24px;
    border-radius: 7px;
    font-size: 11px;
    line-height: 24px;
  }
  .collapsed .badge {
    right: -3px;
    bottom: -3px;
    background: var(--canvas);
    padding: 1.5px;
  }
  .collapsed .foot {
    flex-direction: column;
    width: 100%;
    padding-top: 6px;
    border-top: 1px solid var(--line);
  }
  .collapsed .foot button {
    width: 34px;
    min-height: 30px;
  }
</style>
