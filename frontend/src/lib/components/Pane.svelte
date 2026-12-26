<script lang="ts">
  import type { Session } from '../../../bindings/luna/internal/core';
  import { projectOf, maxPanes } from '../grid.ts';
  import { closePane, currentKey, focusPane } from '../grid.svelte.ts';
  import { noProject, projectless } from '../projects.ts';
  import { app, showPanel } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { pluginDriverName } from '../plugins/plugins.svelte.ts';
  import { isTerminal } from '../view.ts';
  import Conversation from './Conversation.svelte';
  import Icon from './Icon.svelte';
  import Moon from './Moon.svelte';
  import NewSession, { type Choice } from './NewSession.svelte';

  let { key, oncreate }: { key: string; oncreate: (key: string, choice: Choice) => Promise<void> } =
    $props();

  const session = $derived<Session | undefined>(app.sessions.find((s) => s.id === key));
  const projectId = $derived(session ? session.projectId : projectOf(key));
  const project = $derived(
    !projectId || projectId === noProject
      ? projectless(noProject, texts.noProject)
      : app.projects.find((p) => p.id === projectId),
  );
  const focused = $derived(currentKey() === key);
  const title = $derived(session?.title ?? texts.newSession);
  const full = $derived(app.panes.length >= maxPanes);

  function take(event: Event) {
    if (!(event.target as Element).closest('.close-pane')) focusPane(key);
  }

  function add() {
    app.adding = true;
    app.picking = true;
  }
</script>

<!-- A click or a key in a pane gives it the focus; closing it does not. -->
<section
  class={['pane', { focused }]}
  aria-label={title}
  onpointerdowncapture={take}
  onkeydowncapture={take}
>
  <header>
    {#if session}<Moon status={session.status} />{/if}
    <h2>{project?.name ?? texts.noProject}</h2>
    {#if session && app.floatingPlans[session.id]?.minimized}
      <button
        type="button"
        class="quiet plan-header-chip"
        title="Abrir painel flutuante do Plano"
        onclick={() => (app.floatingPlans[session.id].minimized = false)}
      >
        <span
          class={['plan-chip-dot', { loading: !app.floatingPlans[session.id].ready }]}
          aria-hidden="true"
        ></span>
        {app.floatingPlans[session.id].ready
          ? 'Plano · Pronto'
          : app.floatingPlans[session.id].kind === 'plan'
            ? 'Montando plano'
            : 'Preparando perguntas'}
      </button>
    {/if}
    <button
      class="quiet icon"
      disabled={full}
      aria-label={texts.addPane}
      title={full ? texts.panesFull : texts.addPane}
      onclick={add}
    >
      <Icon name="plus" />
    </button>
    <button
      class="quiet icon close-pane"
      aria-label={texts.closePane}
      title={texts.closePaneHint}
      onclick={() => closePane(key)}
    >
      <Icon name="close" />
    </button>
  </header>
  {#if session}
    {#if isTerminal(session.agentId)}
      {#await import('./TerminalView.svelte') then { default: TerminalView }}
        <TerminalView {session} {focused} />
      {/await}
    {:else}
      <Conversation {session} onterminal={() => showPanel('term')} />
    {/if}
  {:else if project}
    <NewSession {project} slot={key} {focused} oncreate={(choice) => oncreate(key, choice)} />
  {/if}
</section>

<style>
  .pane {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--surface);
    border-radius: 16px;
  }
  /* Above its neighbours, for the lists that open over them. */
  .focused {
    z-index: 1;
    box-shadow: 0 0 0 1.5px var(--accent);
  }
  header {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    height: 44px;
    padding: 0 8px 0 14px;
  }
  header :global(.moon) {
    margin: 0;
  }
  h2 {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 600;
  }
  /* The session's views, made to fit a quarter of the window. */
  .pane :global([data-luna='conversation']) {
    --gutter: 14px;
    padding-top: 6px;
  }
  .pane :global(.dockwrap) {
    --gutter: 14px;
    padding-bottom: 12px;
  }
  .pane :global([data-luna='composer'] textarea) {
    height: 32px;
  }
  .pane :global(.chip) {
    min-height: 24px;
  }
  /* A narrow box keeps the files, the agent, the planning toggle and send. */
  .pane :global(.agent .model),
  .pane :global([data-luna='composer'] :is(.context, .usage, .branch, .chip.tree)),
  .pane :global([data-luna='composer'] .chip:not(.question-toggle)) {
    display: none;
  }
  .pane :global([data-luna='composer'] textarea) {
    scrollbar-width: none;
  }
  .pane :global([data-luna='new-session'] [data-luna='logo']) {
    display: none;
  }
  .pane :global([data-luna='new-session']) {
    gap: 8px;
  }
  .pane :global([data-luna='new-session'] h2) {
    margin: 0;
    font-size: 15px;
  }
  .pane :global([data-luna='new-session'] textarea) {
    min-height: 44px;
  }
  .pane :global([data-luna='new-session'] .under) {
    margin-top: -2px;
  }
  .pane :global(:has(> [data-luna='new-session'])) {
    padding: 8px;
  }
  .plan-header-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 11.5px;
    font-weight: 550;
    flex: none;
  }
  .plan-chip-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--done);
  }
  .plan-chip-dot.loading {
    background: var(--moon);
  }
</style>
