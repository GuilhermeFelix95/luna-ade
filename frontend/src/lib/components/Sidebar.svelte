<script lang="ts">
  import { mergeUI, finishMerged } from '../merged.svelte.ts';
  import { families } from '../families.ts';
  import RailProject from './RailProject.svelte';
  let folded = $state<Record<string, boolean>>({});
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
  import { visibleThreads } from '../threads.ts';
  import {
    openPluginView,
    pluginDriverName,
    plugins,
    protectBrand,
  } from '../plugins/plugins.svelte.ts';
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
  let wholeProjects = $state<Record<string, boolean>>({}); // past "show more"
  let mergedSessions = $state<Record<string, boolean | undefined>>({});
  let nowSec = $state(Math.floor(Date.now() / 1000));

  onMount(() => {
    const timer = setInterval(() => (nowSec = Math.floor(Date.now() / 1000)), 60_000);
    return () => clearInterval(timer);
  });

  const isolatedKey = $derived(
    app.sessions
      .filter((s) => s.branch && !s.archivedAt)
      .map((s) => `${s.id}:${s.branch}`)
      .join('|'),
  );

  $effect(() => {
    if (!isolatedKey) {
      mergedSessions = {};
      return;
    }
    const enabled =
      plugins.list.some((p) => p.id === 'worktree-por-conversa' && p.enabled) && !plugins.safe;
    let stale = false;
    let timer: ReturnType<typeof setTimeout>;
    async function scan() {
      try {
        const map = await Sessions.MergedSessions();
        if (stale) return;
        mergedSessions = map ?? {};
        if (enabled)
          for (const id of Object.keys(mergedSessions)) {
            if (stale) return;
            if (mergedSessions[id]) await attempt(() => finishMerged(id));
          }
      } catch {
        if (!stale) mergedSessions = {};
      } finally {
        if (!stale) timer = setTimeout(scan, 15000);
      }
    }
    void scan();
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  });

  const runningIn = (list: Session[]) =>
    list.filter((s) => s.status === 'running' || s.status === 'starting').length;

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
    return pluginDriverName(agentId) || agentId;
  }

  // The selected session and one asking for the user say more, in two lines.
  const detailed = (session: Session) =>
    session.status === 'waiting_approval' || (!app.newIn && session.id === app.selected);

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
  import { pinOrder } from '../projectPins.ts';
  let pins = $state<string[]>([]);
  onMount(() => {
    const saved = localStorage.getItem('luna:pinnedProjects');
    if (saved) pins = saved.split(',').filter(Boolean);
  });
  function pinProject(id: string) {
    pins = pins.includes(id) ? pins.filter((x) => x !== id) : [id, ...pins];
    localStorage.setItem('luna:pinnedProjects', pins.join(','));
  }
  const ordered = $derived(pinOrder(app.projects, pins));
  const groups = $derived(
    sessionsOf('').length ? [...ordered, projectless('', texts.noProject)] : ordered,
  );
  const open = (id: string) => show(id);
  const label = (status: string) => texts.status[status as keyof typeof texts.status] ?? status;
</script>

<nav data-luna="sidebar" class={{ collapsed: app.projectsCollapsed }}>
  <div class="brand">
    <span class="logo-box">
      <img data-luna="logo" src={panther} alt="" width="30" height="30" />
    </span>
    {#if !app.projectsCollapsed}
      <h1 data-luna="brand-name">Luna</h1>
    {/if}
    {#if luna.dev}<span class="dev">DEV</span>{/if}
    <button
      class="quiet icon toggle"
      aria-label={app.projectsCollapsed ? texts.showProjects : texts.collapseProjects}
      title={app.projectsCollapsed ? texts.showProjects : texts.collapseProjects}
      onclick={() => {
        app.projectsCollapsed = !app.projectsCollapsed;
        saveLayout();
        if (!app.projectsCollapsed) void tick().then(protectBrand);
      }}
    >
      <Icon name={app.projectsCollapsed ? 'right' : 'left'} />
    </button>
  </div>
  <button class="new" title={texts.newSession} aria-label={texts.newSession} onclick={onaddsession}>
    <Icon name="plus" />
    {#if !app.projectsCollapsed}{texts.newSession}{/if}
  </button>
  {#if !app.projectsCollapsed}
    <button class="quiet search" aria-label={texts.searchSessions} onclick={onsearch}>
      <Icon name="search" />
      <span>{texts.search}</span>
      <kbd>Ctrl K</kbd>
    </button>
  {/if}
  {#if plugins.sidebar.length}
    <nav class="plugin-nav" aria-label="Plugins">
      {#each plugins.sidebar as item (item.key)}
        {const viewKey = $derived(item.view ? `${item.pluginId}:${item.view}` : '')}
        <button
          class={['quiet', 'plugin-item', { active: !!viewKey && plugins.activeView === viewKey }]}
          title={item.title}
          aria-label={item.title}
          aria-current={viewKey && plugins.activeView === viewKey ? 'page' : undefined}
          onclick={() => {
            if (viewKey) openPluginView(viewKey);
            else item.run?.();
          }}
        >
          <span class="letter" aria-hidden="true">{item.title.slice(0, 1).toUpperCase()}</span>
          {#if !app.projectsCollapsed}<span class="label">{item.title}</span>{/if}
        </button>
      {/each}
    </nav>
  {/if}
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
            {#if pins.includes(project.id)}
              <span class="pin-mark"><Icon name="pin" /></span>
            {/if}
          </button>
          <span class="project-right">
            {const running = $derived(runningIn(list))}
            <span class={['count', { running: running > 0 }]}>
              {#if running > 0}
                <span class="run-arc" aria-hidden="true"></span>
                <span>{texts.runningCount(running)}</span>
              {:else}
                {list.length}
              {/if}
            </span>
            {#if project.id}
              <span class="tools">
                <button
                  class="quiet icon"
                  aria-pressed={pins.includes(project.id)}
                  aria-label={pins.includes(project.id) ? texts.unpin : texts.pin}
                  title={pins.includes(project.id) ? texts.unpin : texts.pin}
                  onclick={() => pinProject(project.id)}
                >
                  <Icon name="pin" />
                </button>
                {#if !project.missing}
                  <button
                    class="quiet icon"
                    aria-label={texts.newSessionIn(project.name)}
                    title={texts.newSessionIn(project.name)}
                    onclick={() => startNew(project.id)}
                  >
                    <Icon name="plus" />
                  </button>
                {/if}
                <button
                  class="quiet icon"
                  aria-label={texts.removeProject(project.name)}
                  title={texts.removeProject(project.name)}
                  onclick={() => onremove(project)}
                >
                  <Icon name="trash" />
                </button>
              </span>
            {/if}
          </span>
        </div>
        {#if project.missing}<p class="missing">{texts.missingFolder}</p>{/if}
      {/if}
      {#if app.projectsCollapsed && list.length}
        <RailProject
          {project}
          sessions={list}
          selected={app.newIn ? '' : app.selected}
          {label}
          onopen={open}
        />
      {/if}
      {#if !app.projectsCollapsed && !isCollapsed && list.length}
        {const tree = $derived(
          families(
            list,
            (id) => list.find((s) => s.id === id)?.parentId ?? null,
            app.projectsCollapsed ? {} : folded,
          ),
        )}
        {const shown = $derived.by(() => {
          const visible = visibleThreads(
            tree.rows,
            app.selected,
            app.projectsCollapsed || !!wholeProjects[project.id],
          );
          const ids = new Set(visible.map((s) => s.id));
          return tree.rows.filter(
            (s) => ids.has(s.id) || tree.children.get(s.id)?.some((child) => ids.has(child.id)),
          );
        })}
        <div class={{ threads: !app.projectsCollapsed }}>
          {#each shown as session (session.id)}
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
              <div
                class={[
                  'item',
                  {
                    closing: mergeUI.closing === session.id,
                    child: !app.projectsCollapsed && tree.nested.has(session.id),
                  },
                ]}
              >
                {#if !app.projectsCollapsed && tree.children.has(session.id)}
                  <button
                    class="quiet icon fold"
                    title="Worktrees"
                    aria-label={'Worktrees de ' + session.title}
                    aria-expanded={!folded[session.id]}
                    onclick={() => (folded[session.id] = !folded[session.id])}
                  >
                    <Icon name={folded[session.id] ? 'right' : 'down'} />
                  </button>
                {/if}
                <button
                  class={[
                    'session',
                    'quiet',
                    {
                      archived: session.archivedAt,
                      wide: !app.projectsCollapsed && detailed(session),
                    },
                  ]}
                  aria-current={!app.newIn && session.id === app.selected}
                  aria-label={
                    app.projectsCollapsed ? `${session.title}, ${label(session.status)}` : undefined
                  }
                  title={
                    app.projectsCollapsed
                      ? `${session.title}, ${label(session.status)}`
                      : `${session.title} (${[agentLabel(session.agentId), session.branch]
                          .filter(Boolean)
                          .join(', ')})`
                  }
                  onclick={() => {
                    open(session.id);
                    if (mergeUI.blocked[session.id]) app.openChanges = session.id;
                  }}
                >
                  {#if app.projectsCollapsed}
                    <Moon status={session.status} live />
                  {:else}
                    <span class="top-row">
                      <Moon status={session.status} live />
                      <span class="title">{session.title}</span>
                      {#if session.branch}
                        {const state = $derived(mergedSessions[session.id])}
                        {const hint = $derived(
                          session.branch +
                            ' · ' +
                            (state === undefined
                              ? 'Merge não verificado'
                              : state
                                ? texts.branchMerged
                                : texts.branchUnmerged),
                        )}
                        <span
                          class={[
                            'merge-mark',
                            { merged: state === true, pending: state === false },
                          ]}
                          title={hint}
                          aria-label={hint}
                          role="img"
                        >
                          <Icon name={state ? 'check' : 'branch'} />
                        </span>
                      {/if}
                      {#if session.pinnedAt > 0}
                        <span class="pin-mark" aria-label={texts.pin}><Icon name="pin" /></span>
                      {/if}
                      {#if !detailed(session) && session.updatedAt}
                        <span class="age">{age(session.updatedAt)}</span>
                      {/if}
                    </span>
                    {#if mergeUI.blocked[session.id] && mergedSessions[session.id]}
                      <span class="meta-row">Limpeza pausada · Revisar</span>
                    {:else if detailed(session)}
                      <span class="meta-row">
                        <span class={['state-label', session.status]}>
                          {[
                            session.status === 'waiting_approval'
                              ? texts.moods.wait
                              : label(session.status),
                            agentLabel(session.agentId),
                            session.updatedAt ? age(session.updatedAt) : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                    {/if}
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
          {#if
            !app.projectsCollapsed && (shown.length < tree.rows.length || wholeProjects[project.id])
          }
            <button
              class="quiet more"
              onclick={() => (wholeProjects[project.id] = !wholeProjects[project.id])}
            >
              {wholeProjects[project.id]
                ? texts.showLess
                : texts.showMore(tree.rows.length - shown.length)}
            </button>
          {/if}
        </div>
      {/if}
    {/each}
  </div>
  <div class="foot">
    {#if app.projectsCollapsed}
      <button
        class="quiet icon"
        title={texts.searchSessions}
        aria-label={texts.searchSessions}
        onclick={onsearch}
      >
        <Icon name="search" />
      </button>
    {/if}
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
  @media (prefers-reduced-motion: no-preference) {
    .item.closing {
      overflow: hidden;
      animation: closeRow var(--motion-fast) forwards;
    }
    @keyframes closeRow {
      from {
        max-height: 56px;
      }
      to {
        max-height: 0;
        opacity: 0;
      }
    }
  }
  .item.child {
    margin-left: 18px;
    border-left: 1px solid var(--line);
    padding-left: 5px;
  }
  .item:has(.fold) {
    display: flex;
    align-items: center;
  }
  .fold {
    flex: none;
    width: 22px;
  }
  nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 260px;
    min-height: 0;
    padding: 14px 10px 10px;
    overflow: hidden;
    transition: width var(--slide);
  }
  /* The contents keep their final width while the bar moves: nothing rewraps. */
  nav > * {
    animation: appear var(--slide);
  }
  nav:not(.collapsed) > * {
    min-width: 240px;
  }
  .collapsed > * {
    animation-name: appear-again;
  }
  /* The same amber of the icon, in both themes. */
  .dev {
    padding: 1px 6px;
    color: #151820;
    font-size: 10px;
    font-weight: 700;
    background: #f3c56b;
    border-radius: 4px;
  }
  .brand {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    padding-left: 4px;
  }
  .logo-box {
    display: flex;
    flex: none;
  }
  h1 {
    font-size: 14px;
    letter-spacing: -0.01em;
  }
  .toggle {
    margin-left: auto;
  }
  .new {
    flex: none;
    justify-content: flex-start;
    min-height: 40px;
    margin-top: 8px;
    padding: 0 12px;
    font-weight: 600;
    border-radius: 12px;
  }
  .search {
    flex: none;
    justify-content: flex-start;
    min-height: 34px;
    padding: 0 12px;
    font-size: 12px;
    font-weight: 400;
  }
  .search span {
    flex: 1;
    text-align: left;
  }
  kbd {
    padding: 0 6px;
    font:
      12px ui-monospace,
      monospace;
    background: var(--raise);
    border-radius: 5px;
  }
  .tree {
    flex: 1;
    min-height: 0;
    overflow: auto;
    scrollbar-width: none;
  }
  .tree::-webkit-scrollbar {
    display: none;
  }
  .project {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 14px 0 4px;
    color: var(--muted);
    font-size: 12px;
    font-weight: 600;
  }
  .project-toggle {
    flex: 1;
    justify-content: flex-start;
    gap: 6px;
    min-width: 0;
    min-height: 22px;
    padding: 0 6px;
    font-size: 12px;
    font-weight: 600;
  }
  button.project-toggle,
  button.project-toggle:hover {
    color: var(--text);
    background: none;
  }
  .project-toggle :global(svg) {
    flex: none;
    width: 12px;
    height: 12px;
    color: var(--muted);
  }
  .ava {
    display: flex;
    flex: none;
  }
  .ava > :global(*) {
    width: 18px;
    height: 18px;
    font-size: 10px;
    line-height: 18px;
    border-radius: 6px;
  }
  .project-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .project-right {
    position: relative;
    display: flex;
    flex: none;
    align-items: center;
    padding-right: 8px;
  }
  .count {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    transition: opacity var(--motion-fast);
  }
  .count.running {
    color: var(--accent);
    font-weight: 500;
  }
  .run-arc {
    display: inline-block;
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 1.5px solid color-mix(in srgb, var(--accent) 22%, transparent);
    border-top-color: var(--accent);
    border-right-color: var(--accent);
    animation: spin-arc 0.9s linear infinite;
  }
  @keyframes spin-arc {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .run-arc {
      animation: none;
    }
  }
  .merge-mark {
    display: inline-flex;
    flex: none;
    color: var(--muted);
    opacity: 0.72;
  }
  .merge-mark.pending {
    color: var(--add);
    opacity: 1;
  }
  .merge-mark.merged {
    color: var(--accent);
    opacity: 0.95;
  }
  .merge-mark :global(svg) {
    width: 11.5px;
    height: 11.5px;
  }
  .tools {
    position: absolute;
    right: 0;
    display: flex;
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--motion-fast);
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
  .tools :global(svg),
  .actions :global(svg) {
    width: 13px;
    height: 13px;
  }
  .missing {
    padding-left: 8px;
    color: var(--error);
  }
  .item {
    position: relative;
    padding: 1px 0;
  }
  .session {
    flex-direction: column;
    align-items: stretch;
    gap: 1px;
    width: 100%;
    min-height: 28px;
    padding: 0 8px;
    font-weight: 400;
    text-align: left;
    border-radius: 8px;
  }
  .session.wide {
    min-height: 44px;
  }
  /* The line ties the sessions to their project. */
  .threads {
    margin-left: 11px;
    padding-left: 5px;
    border-left: 1px solid var(--line);
  }
  .age,
  .more {
    flex: none;
    color: var(--muted);
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
  }
  .more {
    justify-content: flex-start;
    width: 100%;
    min-height: 24px;
    padding: 0 8px 0 26px;
    font-weight: 400;
  }
  button.session,
  button.session:hover {
    color: var(--text);
  }
  button.session:hover {
    background: color-mix(in srgb, var(--raise) 60%, transparent);
  }
  button.session[aria-current='true'] {
    font-weight: 600;
    background: var(--raise);
  }
  .top-row,
  .meta-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .session :global(.moon) {
    width: 10px;
    height: 10px;
    margin: 0;
  }
  .title,
  .state-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meta-row {
    padding-left: 18px;
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 400;
  }
  .state-label.waiting_approval {
    color: var(--moon);
  }
  .state-label.error {
    color: var(--error);
  }
  /* The actions cover the end of the first line, which is cut before them. */
  .actions {
    position: absolute;
    top: 2px;
    right: 2px;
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
  .actions button[aria-pressed='true'],
  .archive[aria-pressed='true'] {
    color: var(--accent);
  }
  .archive[aria-pressed='true'] {
    background: var(--raise);
  }
  .rename {
    width: 100%;
  }
  .archived {
    opacity: 0.6;
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .collapsed {
    align-items: center;
    width: 60px;
    padding: 14px 6px 10px;
  }
  .collapsed .brand {
    flex-direction: column;
    padding: 0;
  }
  .collapsed .new {
    justify-content: center;
    width: 38px;
    min-height: 38px;
    padding: 0;
  }
  .collapsed .tree {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
  }
  .collapsed .ava {
    margin-top: 14px;
  }
  .collapsed .item {
    display: flex;
    justify-content: center;
  }
  .collapsed .session {
    align-items: center;
    justify-content: center;
    width: 30px;
    min-height: 24px;
    padding: 0;
  }
  .collapsed .session[aria-current='true'] {
    background: var(--surface);
    box-shadow: none;
  }
  .collapsed .foot {
    flex-direction: column;
  }
  .plugin-nav {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0 0 6px;
  }
  .plugin-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 10px;
    border-radius: 8px;
    font-size: 13px;
    text-align: left;
  }
  .plugin-item.active {
    background: var(--raise);
    color: var(--text);
  }
  .plugin-item .letter {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    border-radius: 6px;
    background: var(--raise);
    font-size: 11px;
    font-weight: 600;
    flex: none;
  }
  .plugin-item .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .collapsed .plugin-item {
    justify-content: center;
    padding: 6px;
  }
</style>
