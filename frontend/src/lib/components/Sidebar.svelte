<script lang="ts">
  import type { Project } from '../../../bindings/luna/internal/core';
  import panther from '../pantera.svg';
  import { app, saveLayout } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';
  import Moon from './Moon.svelte';
  import ProjectIcon from './ProjectIcon.svelte';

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
  const open = (id: string) => {
    app.selected = id;
    app.newIn = '';
  };
  const label = (status: string) => texts.status[status as keyof typeof texts.status] ?? status;
</script>

<nav class={{ collapsed: app.projectsCollapsed }}>
  <div class="brand">
    <img src={panther} alt="" width="22" height="22" />
    {#if !app.projectsCollapsed}
      <h1>Luna</h1>
    {/if}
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
  <button
    class="new"
    title={texts.newSession}
    aria-label={texts.newSession}
    disabled={!app.projects.length}
    onclick={onaddsession}
  >
    <Icon name="plus" />
    {#if !app.projectsCollapsed}{texts.newSession}{/if}
  </button>
  <div class="tree">
    {#each app.projects as project (project.id)}
      {#if !app.projectsCollapsed}
        <div class="project">
          <span title={project.path}>{project.name}</span>
          <span class="tools">
            <button
              class="quiet icon"
              aria-label={texts.newSessionIn(project.name)}
              title={texts.newSessionIn(project.name)}
              onclick={() => (app.newIn = project.id)}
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
        </div>
        {#if project.missing}<p class="missing">{texts.missingFolder}</p>{/if}
      {/if}
      {#each sessionsOf(project.id) as session (session.id)}
        <button
          class={['session', 'quiet', { archived: session.archivedAt }]}
          aria-current={!app.newIn && session.id === app.selected}
          aria-label={
            app.projectsCollapsed ? `${session.title}, ${label(session.status)}` : undefined
          }
          title={app.projectsCollapsed ? `${session.title}, ${label(session.status)}` : undefined}
          onclick={() => open(session.id)}
        >
          <span class="mark">
            <ProjectIcon {project} />
            <!-- Collapsed there is no status text: the moon stays, in a corner. -->
            {#if app.projectsCollapsed}
              <span class="badge"><Moon status={session.status} /></span>
            {/if}
          </span>
          {#if !app.projectsCollapsed}
            <span class="name">
              {session.title}
              <small class={{ waiting: session.status === 'waiting_approval' }}>
                {label(session.status)}
              </small>
            </span>
          {/if}
        </button>
      {/each}
    {/each}
  </div>
  {#if !app.projectsCollapsed}
    <label class="archive muted">
      <input type="checkbox" bind:checked={app.showArchived} />
      {texts.showArchived}
    </label>
  {/if}
  <div class="foot">
    <button
      class="quiet open"
      title={texts.addProject}
      aria-label={texts.addProject}
      onclick={onaddproject}
    >
      <Icon name="folder" />
      {#if !app.projectsCollapsed}{texts.addProject}{/if}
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
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .archived {
    opacity: 0.6;
  }
  small {
    display: block;
    color: var(--muted);
    font-size: 11.5px;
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
    scale: 0.75;
  }
  .collapsed .mark {
    margin-top: 0;
  }
  .archive {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 0 8px;
    font-size: 12px;
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .open {
    flex: 1;
    justify-content: flex-start;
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
  .collapsed .open {
    flex: none;
    width: 28px;
    padding: 0;
    justify-content: center;
  }
</style>
