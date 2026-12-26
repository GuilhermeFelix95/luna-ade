<script lang="ts">
  import VisualPanel from './VisualPanel.svelte';
  import type { Project, Session } from '../../../bindings/luna/internal/core';
  import { app, saveLayout, showPanel } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { plugins } from '../plugins/plugins.svelte.ts';
  import { panelTab, panelWidth, isTerminal } from '../view.ts';
  import ChangesPanel from './ChangesPanel.svelte';
  import FilesPanel from './FilesPanel.svelte';
  import Icon from './Icon.svelte';
  import PluginPanel from './PluginPanel.svelte';
  import WorktreesPanel from './WorktreesPanel.svelte';

  // The parent recreates this component for each session. A new session not yet
  // started only has its project's files.
  let { session, project }: { session?: Session; project?: Project } = $props();

  // A terminal session already has its terminal in the middle.
  const hasShell = $derived(!!session && !isTerminal(session.agentId));
  const chosen = $derived(
    panelTab(
      app.panelTab,
      plugins.panels.map((p) => p.key),
      hasShell,
    ),
  );
  // The choice saved is not changed by a pane that cannot show it.
  const tab = $derived(!session && chosen === 'diff' ? 'files' : chosen);
  // The files of a project are asked for by its id.
  const folder = $derived(
    session ??
      ({ id: project!.id, projectId: project!.id, worktree: project!.path } as unknown as Session),
  );
  const extra = $derived(plugins.panels.find((p) => p.key === tab));
  const initial = (title: string) => title.trim().charAt(0).toUpperCase();
  const open = $derived(!app.panelCollapsed);

  let changes = $state<ReturnType<typeof ChangesPanel>>();
  let worktrees = $state<ReturnType<typeof WorktreesPanel>>();
  let dragging = $state(false);

  function resize(width: number) {
    app.panelWidth = panelWidth(width, window.innerWidth);
  }

  function onkeydown(event: KeyboardEvent) {
    const step = { ArrowLeft: 20, ArrowRight: -20 }[event.key];
    if (!step) return;
    event.preventDefault();
    resize(app.panelWidth + step);
    saveLayout();
  }
</script>

<aside
  data-luna="panel"
  class={{ open, dragging }}
  style:width={open ? `${app.panelWidth}px` : '0px'}
  inert={!open}
  style:--content={`${app.panelWidth - 24}px`}
  aria-label={texts.panel}
>
  {#if open}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      class="resize"
      role="separator"
      aria-orientation="vertical"
      aria-label={texts.panelWidth}
      aria-valuenow={app.panelWidth}
      tabindex="0"
      {onkeydown}
      onpointerdown={(e) => {
        e.preventDefault(); // or the drag selects the text around it
        dragging = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onpointermove={(e) => dragging && resize(window.innerWidth - e.clientX)}
      onpointerup={() => {
        dragging = false;
        saveLayout();
      }}
    ></div>
    <header>
      <div class="tabs" role="tablist">
        {#if session}
          <button
            role="tab"
            aria-selected={tab === 'diff'}
            aria-label={texts.changes}
            title={texts.changes}
            onclick={() => showPanel('diff')}
          >
            <Icon name="diff" /><span class="label">{texts.changes}</span>
          </button>
        {/if}
        {#if hasShell}
          <button
            role="tab"
            aria-selected={tab === 'term'}
            aria-label={texts.terminal}
            title={texts.terminal}
            onclick={() => showPanel('term')}
          >
            <Icon name="terminal" /><span class="label">{texts.terminal}</span>
          </button>
        {/if}
        <button
          role="tab"
          aria-selected={tab === 'files'}
          aria-label={texts.filesTab}
          title={texts.filesTab}
          onclick={() => showPanel('files')}
        >
          <Icon name="folder" /><span class="label">{texts.filesTab}</span>
        </button>
        <button
          role="tab"
          aria-selected={tab === 'worktrees'}
          aria-label={texts.worktreesTab}
          title={texts.worktreesTab}
          onclick={() => showPanel('worktrees')}
        >
          <Icon name="branch" /><span class="label">{texts.worktreesTab}</span>
        </button>
        <button
          role="tab"
          aria-label="Visuals"
          title="Visuals"
          aria-selected={tab === 'visuals'}
          onclick={() => showPanel('visuals')}
        >
          <Icon name="visuals" /><span class="label">Visuals</span>
        </button>
        {#each plugins.panels as panel (panel.key)}
          <button
            role="tab"
            aria-selected={tab === panel.key}
            aria-label={panel.title}
            title={panel.title}
            onclick={() => showPanel(panel.key)}
          >
            <span class="letter" aria-hidden="true">{initial(panel.title)}</span>
            <span class="label">{panel.title}</span>
          </button>
        {/each}
      </div>
      {#if tab === 'diff' || tab === 'worktrees'}
        <button
          class="quiet icon"
          aria-label={texts.refresh}
          title={texts.refresh}
          onclick={() => (tab === 'worktrees' ? worktrees?.refresh() : changes?.refresh())}
        >
          <Icon name="refresh" />
        </button>
      {/if}
      <button
        class="quiet icon"
        aria-label={texts.collapse}
        title={texts.collapse}
        onclick={() => {
          app.panelCollapsed = true;
          saveLayout();
        }}
      >
        <Icon name="close" />
      </button>
    </header>
  {/if}
  {#if open && tab === 'visuals'}<VisualPanel id={folder.id} />{/if}
  <!-- Stays mounted when hidden: it counts the changed files. -->
  {#if session}
    <div class="pane" hidden={!open || tab !== 'diff'}>
      <ChangesPanel bind:this={changes} {session} visible={open && tab === 'diff'} />
    </div>
  {/if}
  {#if open && tab === 'term' && session}
    {#await import('./TerminalView.svelte') then { default: TerminalView }}
      <TerminalView {session} />
    {/await}
  {/if}
  {#if open && tab === 'files'}
    <FilesPanel
      session={folder}
      project={app.projects.find((p) => p.id === folder.projectId)?.name ?? texts.noProject}
    />
  {/if}
  {#if open && tab === 'worktrees'}
    <WorktreesPanel
      bind:this={worktrees}
      projectId={folder.projectId}
      sessionId={session?.id ?? ''}
    />
  {/if}
  {#if open && extra}
    {#key extra}
      <PluginPanel panel={extra} />
    {/key}
  {/if}
</aside>

<style>
  aside {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    transition: width var(--slide);
  }
  .open {
    margin: 8px 8px 8px 0;
    padding: 0 12px;
    background: var(--surface);
    border-radius: 18px;
  }
  .dragging {
    transition: none; /* the width follows the pointer */
  }
  /* The contents keep their final width while the panel moves: nothing rewraps
     and the terminal is not resized on the way. Global: the terminal, files and
     worktrees are roots of other components. */
  .open > :global(:not(.resize)) {
    min-width: var(--content);
    animation: appear var(--slide);
  }
  .resize {
    position: absolute;
    top: 16px;
    bottom: 16px;
    left: 0;
    z-index: 2;
    width: 8px;
    border-radius: 4px;
    cursor: col-resize;
    touch-action: none;
  }
  .resize:hover,
  .resize:focus-visible {
    background: var(--line);
  }
  header {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 52px;
    flex: none;
  }
  .tabs {
    display: flex;
    gap: 2px;
    min-width: 0;
    margin-right: auto;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .tabs button[aria-selected='false'] .label {
    display: none;
  }
  .letter {
    display: inline-grid;
    place-items: center;
    width: 16px;
    height: 16px;
    font-size: 10px;
    font-weight: 700;
    line-height: 1;
    border: 1.5px solid currentColor;
    border-radius: 5px;
  }
  .tabs button {
    flex: none;
    min-height: 28px;
    padding: 0 10px;
    color: var(--muted);
    font-size: 12.5px;
    font-weight: 400;
    background: none;
    border-radius: 999px;
  }
  .tabs button[aria-selected='true'] {
    color: var(--accent);
    background: var(--raise);
  }
  .pane {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }
  .pane[hidden] {
    display: none;
  }
  /* The terminal brings its own margin for the middle of the window. */
  aside > :global(.terminal) {
    margin: 6px 0 8px;
  }
</style>
