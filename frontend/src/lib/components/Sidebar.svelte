<script lang="ts">
  import type { Project } from '../../../bindings/luna/internal/core';
  import { app, saveLayout } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import Moon from './Moon.svelte';

  let {
    onaddproject,
    onaddsession,
    onremove,
  }: {
    onaddproject: () => void;
    onaddsession: () => void;
    onremove: (project: Project) => void;
  } = $props();

  const sessionsOf = (id: string) =>
    app.sessions.filter((s) => s.projectId === id && (app.showArchived || !s.archivedAt));
  const label = (status: string) => texts.status[status as keyof typeof texts.status] ?? status;
</script>

<nav class={{ collapsed: app.projectsCollapsed }}>
  <header>
    {#if !app.projectsCollapsed}<h1>Luna</h1>{/if}
    <button
      class="quiet toggle"
      aria-label={app.projectsCollapsed ? texts.showProjects : texts.collapseProjects}
      title={app.projectsCollapsed ? texts.showProjects : texts.collapseProjects}
      onclick={() => {
        app.projectsCollapsed = !app.projectsCollapsed;
        saveLayout();
      }}
    >
      {app.projectsCollapsed ? '⟩' : '⟨'}
    </button>
  </header>
  <div class="tree">
    {#if !app.projects.length && !app.projectsCollapsed}<p class="muted">{texts.firstUse}</p>{/if}
    {#each app.projects as project (project.id)}
      {#if !app.projectsCollapsed}
        <div class="project">
          <span title={project.path}>{project.name}</span>
          <button
            class="quiet"
            aria-label={texts.removeProject(project.name)}
            title={texts.removeProject(project.name)}
            onclick={() => onremove(project)}
          >
            ×
          </button>
        </div>
        {#if project.missing}<p class="missing">{texts.missingFolder}</p>{/if}
      {/if}
      {#each sessionsOf(project.id) as session (session.id)}
        <button
          class={['session', 'quiet', { archived: session.archivedAt }]}
          aria-current={session.id === app.selected}
          aria-label={
            app.projectsCollapsed ? `${session.title}, ${label(session.status)}` : undefined
          }
          title={app.projectsCollapsed ? `${session.title}, ${label(session.status)}` : undefined}
          onclick={() => (app.selected = session.id)}
        >
          <Moon status={session.status} />
          {#if !app.projectsCollapsed}
            <span>
              {session.title}
              <small>
                {label(session.status)}
                {#if session.allowAll}· <b>{texts.allowAll}</b>{/if}
              </small>
            </span>
          {/if}
        </button>
      {/each}
    {/each}
  </div>
  {#if !app.projectsCollapsed}
    <div class="foot">
      <label class="muted">
        <input type="checkbox" bind:checked={app.showArchived} />
        {texts.showArchived}
      </label>
      <button onclick={onaddproject}>{texts.plusProject}</button>
      <button onclick={onaddsession} disabled={!app.projects.length}>{texts.plusSession}</button>
      <button class="quiet" onclick={() => (app.settingsOpen = true)}>{texts.settings}</button>
    </div>
  {/if}
</nav>

<style>
  nav {
    width: 220px;
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--side);
    border-right: 1px solid var(--line);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 56px;
    flex: none;
    padding: 0 8px 0 14px;
    border-bottom: 1px solid var(--line);
  }
  h1 {
    font-size: 16px;
  }
  .toggle {
    width: 28px;
    padding: 4px 0;
  }
  .collapsed {
    width: 44px;
  }
  .collapsed header {
    justify-content: center;
    padding: 0;
  }
  .collapsed .tree {
    padding: 0 6px;
  }
  .collapsed .session {
    justify-content: center;
    padding: 7px 0;
  }
  .tree {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 0 8px;
  }
  .tree p {
    padding: 8px 6px 0;
  }
  .project {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 12px;
    padding-left: 6px;
    font-weight: 600;
  }
  .missing {
    color: var(--error);
  }
  .session {
    display: flex;
    gap: 8px;
    width: 100%;
    margin-top: 2px;
    padding: 5px 6px;
    text-align: left;
  }
  .session[aria-current='true'] {
    background: var(--panel);
    border-color: var(--line);
  }
  .session span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .archived {
    opacity: 0.6;
  }
  small {
    display: block;
    color: var(--muted);
  }
  b {
    color: var(--error);
  }
  .foot {
    display: grid;
    gap: 4px;
    padding: 8px;
  }
  .foot label {
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 0 6px 4px;
  }
</style>
