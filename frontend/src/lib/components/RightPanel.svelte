<script lang="ts">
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

  let count = $state(0);
  let changes = $state<ReturnType<typeof ChangesPanel>>();
  let worktrees = $state<ReturnType<typeof WorktreesPanel>>();
  let dragging = $state(false);

  const changed = $derived(count ? texts.changedFiles(count) : texts.changes);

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
  style:width={open ? `${app.panelWidth}px` : '44px'}
  style:--content={`${app.panelWidth - 16}px`}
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
        <Icon name="right" />
      </button>
    </header>
  {:else}
    <div class="rail">
      <button
        class="quiet icon"
        aria-label={texts.expand}
        title={texts.expand}
        onclick={() => showPanel(tab)}
      >
        <Icon name="left" />
      </button>
      {#if session}
        <button
          class="quiet icon"
          aria-label={changed}
          title={changed}
          onclick={() => showPanel('diff')}
        >
          <Icon name="diff" />
          {#if count}<span class="badge">{count}</span>{/if}
        </button>
      {/if}
      {#if hasShell}
        <button
          class="quiet icon"
          aria-label={texts.terminal}
          title={texts.terminal}
          onclick={() => showPanel('term')}
        >
          <Icon name="terminal" />
        </button>
      {/if}
      <button
        class="quiet icon"
        aria-label={texts.filesTab}
        title={texts.filesTab}
        onclick={() => showPanel('files')}
      >
        <Icon name="folder" />
      </button>
      <button
        class="quiet icon"
        aria-label={texts.worktreesTab}
        title={texts.worktreesTab}
        onclick={() => showPanel('worktrees')}
      >
        <Icon name="branch" />
      </button>
      {#each plugins.panels as panel (panel.key)}
        <button
          class="quiet icon"
          aria-label={panel.title}
          title={panel.title}
          onclick={() => showPanel(panel.key)}
        >
          <span class="letter" aria-hidden="true">{initial(panel.title)}</span>
        </button>
      {/each}
    </div>
  {/if}
  <!-- Stays mounted when hidden: it counts the changed files. -->
  {#if session}
    <div class="pane" hidden={!open || tab !== 'diff'}>
      <ChangesPanel
        bind:this={changes}
        {session}
        visible={open && tab === 'diff'}
        oncount={(n) => (count = n)}
      />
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
    padding: 8px 8px 0;
    overflow: hidden;
    transition: width var(--slide);
  }
  .dragging {
    transition: none; /* the width follows the pointer */
  }
  /* The contents keep their final width while the panel moves: nothing rewraps
     and the terminal is not resized on the way. */
  .open > :not(.resize) {
    min-width: var(--content);
    animation: appear var(--slide);
  }
  .rail {
    animation: appear var(--slide);
  }
  .resize {
    position: absolute;
    top: 8px;
    bottom: 0;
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
    height: 44px;
    flex: none;
  }
  .tabs {
    display: flex;
    gap: 2px;
    min-width: 0;
    margin-right: auto;
    padding: 3px;
    overflow-x: auto;
    scrollbar-width: none;
    background: var(--raise);
    border-radius: 10px;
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
    min-height: 24px;
    background: none;
    color: var(--muted);
  }
  .tabs button[aria-selected='true'] {
    background: var(--surface);
    color: var(--text);
  }
  .rail {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    margin: 0 -4px;
    padding-top: 4px;
  }
  .rail button {
    position: relative;
    width: 32px;
    min-height: 32px;
  }
  .badge {
    position: absolute;
    top: -2px;
    right: -3px;
    min-width: 15px;
    height: 15px;
    padding: 0 4px;
    font-size: 10px;
    font-weight: 700;
    line-height: 15px;
    color: var(--on-accent);
    background: var(--accent);
    border-radius: 999px;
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
