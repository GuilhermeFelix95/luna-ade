<script lang="ts">
  import type { Project } from '../../../bindings/luna/internal/core';
  import { app } from '../state.svelte.ts';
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

<nav>
  <h1>Luna</h1>
  <div class="tree">
    {#if !app.projects.length}<p class="muted">{texts.firstUse}</p>{/if}
    {#each app.projects as project (project.id)}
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
      {#each sessionsOf(project.id) as session (session.id)}
        <button
          class={['session', 'quiet', { archived: session.archivedAt }]}
          aria-current={session.id === app.selected}
          onclick={() => (app.selected = session.id)}
        >
          <Moon status={session.status} />
          <span>
            {session.title}
            <small>
              {label(session.status)}
              {#if session.allowAll}· <b>{texts.allowAll}</b>{/if}
            </small>
          </span>
        </button>
      {/each}
    {/each}
  </div>
  <div class="foot">
    <label class="muted">
      <input type="checkbox" bind:checked={app.showArchived} />
      {texts.showArchived}
    </label>
    <button onclick={onaddproject}>{texts.plusProject}</button>
    <button onclick={onaddsession} disabled={!app.projects.length}>{texts.plusSession}</button>
    <button class="quiet" onclick={() => (app.settingsOpen = true)}>{texts.settings}</button>
  </div>
</nav>

<style>
  nav {
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--side);
    border-right: 1px solid var(--line);
  }
  h1 {
    display: flex;
    align-items: center;
    height: 56px;
    padding: 0 14px;
    font-size: 16px;
    border-bottom: 1px solid var(--line);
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
