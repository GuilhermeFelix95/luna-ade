<script lang="ts">
  import { mergeUI } from './lib/merged.svelte.ts';
  import { moveParents } from './lib/families.ts';
  import { pendingMessage } from './lib/chat/history.ts';
  import { isTerminal, panelTab } from './lib/view.ts';
  import { switchPanel, type PanelState } from './lib/projectPanel.ts';
  import { playNoticeSound } from './lib/sound.ts';
  import { onMount, tick, untrack } from 'svelte';
  import panther from './lib/pantera.svg';
  import PanelButtons from './lib/components/PanelButtons.svelte';
  import { Events } from '@wailsio/runtime';
  import { Projects, Sessions, Window } from '../bindings/luna/internal/app';
  import type { Project, Session } from '../bindings/luna/internal/core';
  import RightPanel from './lib/components/RightPanel.svelte';
  import Conversation from './lib/components/Conversation.svelte';
  import FloatingCards from './lib/components/FloatingCards.svelte';
  import { stepsDone } from './lib/plan.ts';
  import { centre, glide } from './lib/glide.ts';
  import ConfirmDialog from './lib/components/ConfirmDialog.svelte';
  import { unsavedFiles } from './lib/edits.ts';
  import Grid from './lib/components/Grid.svelte';
  import Icon from './lib/components/Icon.svelte';
  import { projectOf } from './lib/grid.ts';
  import { addPane, prune, restorePanes, show, started, startNew } from './lib/grid.svelte.ts';
  import NewSession, { type Choice } from './lib/components/NewSession.svelte';
  import ProjectPicker from './lib/components/ProjectPicker.svelte';
  import Sidebar from './lib/components/Sidebar.svelte';
  import SelfUpdate from './lib/components/SelfUpdate.svelte';
  import OnboardingDialog from './lib/components/OnboardingDialog.svelte';
  import { shouldShowOnboarding } from './lib/onboarding.ts';
  import WhatsNewDialog from './lib/components/WhatsNewDialog.svelte';
  import { luna } from './lib/selfupdate.svelte.ts';
  import UpdateNotice from './lib/components/UpdateNotice.svelte';
  import PluginPanel from './lib/components/PluginPanel.svelte';
  import {
    closePluginModal,
    closePluginView,
    loadPlugins,
    pluginDriverName,
    plugins,
    sendMessage,
  } from './lib/plugins/plugins.svelte.ts';
  import {
    app,
    attempt,
    attemptBackground,
    listen,
    loadLayout,
    loadPreferences,
    moveFiles,
    reload,
    saveLayout,
    showPanel,
  } from './lib/state.svelte.ts';
  import { texts } from './lib/texts.ts';
  import { initVoice } from './lib/voice.svelte.ts';
  import { noProject, projectless } from './lib/projects.ts';
  import { loadUsage } from './lib/usage.svelte.ts';

  interface Question {
    title: string;
    body: string;
    detail?: string;
    confirm: string;
    answer: (confirmed: boolean) => void;
  }

  let question = $state<Question | null>(null);
  const selected = $derived(
    app.newIn ? undefined : app.sessions.find((s) => s.id === app.selected),
  );
  const activePluginView = $derived(
    plugins.activeView ? plugins.views.find((v) => v.key === plugins.activeView) : undefined,
  );
  // With no session on screen, a new one is offered.
  const project = $derived(
    selected
      ? undefined
      : projectOf(app.newIn) === noProject
        ? projectless(noProject, texts.noProject)
        : (app.projects.find((p) => p.id === projectOf(app.newIn)) ?? app.projects[0]),
  );
  const newKey = $derived(app.newIn || (project?.id ?? ''));
  const chat = $derived(!!selected && !isTerminal(selected.agentId));
  // The focused pane of a new session has its project's files at the right.
  const paneProject = $derived(
    app.panes.length ? app.projects.find((p) => !p.missing && p.id === project?.id) : undefined,
  );

  const single = $derived(!app.panes.length && !!selected);
  // The floating cards give way to the open panel.
  const floating = $derived(single && app.panelCollapsed);
  const fileCount = $derived(selected ? (app.changes[selected.id]?.length ?? 0) : 0);
  const steps = $derived(selected ? (app.plans[selected.id] ?? []) : []);
  const changesOpen = $derived(
    fileCount > 0 &&
      Boolean(
        selected &&
        (app.openChanges === selected.id ||
          (app.autoShowChanges && !app.dismissedChanges[selected.id])),
      ),
  );
  const hasFloatingPlan = $derived(
    Boolean(
      selected && app.floatingPlans[selected.id] && !app.floatingPlans[selected.id].minimized,
    ),
  );
  const carded = $derived(
    floating && (changesOpen || hasFloatingPlan || (steps.length > 0 && !app.hidePlan)),
  );
  let main = $state<HTMLElement>();
  let pluginModalEl = $state<HTMLElement>();
  let pluginModalClose = $state<HTMLButtonElement>();
  let lastFocused: HTMLElement | null = null;
  let wasModalOpen = false;
  $effect(() => {
    const isOpen = !!plugins.modal;
    if (isOpen && !wasModalOpen) {
      lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      void tick().then(() => pluginModalClose?.focus());
    } else if (!isOpen && wasModalOpen && lastFocused) {
      lastFocused.focus();
      lastFocused = null;
    }
    wasModalOpen = isOpen;
  });
  let wasCarded = false;
  $effect.pre(() => {
    const now = carded;
    if (now === wasCarded || !main) return;
    wasCarded = now;
    const parts = [...main.querySelectorAll("[data-luna='conversation'], .dockwrap")];
    const from = parts.map(centre);
    void tick().then(() => glide(parts, from));
  });

  const shownTab = $derived(
    app.panelCollapsed
      ? ''
      : panelTab(
          app.panelTab,
          plugins.panels.map((p) => p.key),
          !!selected && !isTerminal(selected.agentId),
        ),
  );
  // Each project keeps its own right panel, also across restarts.
  const panels: Record<string, PanelState> = JSON.parse(
    localStorage.getItem('luna:panels') ?? '{}',
  );
  let panelProject: string | undefined;
  $effect(() => {
    const id = selected?.projectId ?? app.newIn;
    if (!id || id === panelProject) return;
    untrack(() => {
      const current = { collapsed: app.panelCollapsed, tab: app.panelTab };
      const next = switchPanel(panels, panelProject, id, current);
      panelProject = id;
      app.panelCollapsed = next.collapsed;
      app.panelTab = next.tab;
    });
  });
  // What the user opens or closes is remembered for the project on screen.
  $effect(() => {
    const current = { collapsed: app.panelCollapsed, tab: app.panelTab };
    if (!panelProject) return;
    panels[panelProject] = current;
    localStorage.setItem('luna:panels', JSON.stringify(panels));
  });
  const projectName = $derived(
    selected
      ? (app.projects.find((p) => p.id === selected.projectId)?.name ?? texts.noProject)
      : '',
  );

  function toggle(tab: string) {
    if (shownTab === tab) {
      app.panelCollapsed = true;
      saveLayout();
    } else showPanel(tab);
  }

  function showPlan() {
    app.hidePlan = false;
    saveLayout();
  }

  // Closing the window with files not saved asks first.
  const unsaved = $derived(unsavedFiles(app.edits, [...app.sessions, ...app.projects]));
  let quitting = $state(false);
  let searchOpen = $state(false);
  $effect(() => {
    const any = unsaved.length > 0;
    void Window.SetUnsaved(any);
  });
  $effect(() => {
    const visibleIds = app.panes.filter((p) => app.sessions.some((s) => s.id === p));
    void Sessions.SetVisible(visibleIds);
  });
  onMount(() => Events.On('window.unsaved', () => (quitting = true)));
  // A notice was clicked.
  onMount(() => Events.On('session.open', ({ data }) => show(data.sessionId)));
  onMount(() => Events.On('notify.sound', ({ data }) => playNoticeSound(data?.kind)));

  onMount(() => {
    const off = listen();
    void attempt(async () => {
      await Promise.all([reload(), loadLayout()]);
      if (await moveParents(app.sessions, localStorage, Sessions.SetParent)) await reload();
      await restorePanes(); // once it is known what still exists
    });
    void attemptBackground(loadPreferences);
    initVoice();
    if (shouldShowOnboarding()) app.onboardingOpen = true;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchOpen = !searchOpen;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    requestAnimationFrame(() => {
      void Window.Ready();
      void loadUsage(); // ready before the dialog is asked for
      void loadPlugins();
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      off();
    };
  });

  function ask(q: Omit<Question, 'answer'>): Promise<boolean> {
    return new Promise((resolve) => {
      question = {
        ...q,
        answer: (confirmed) => {
          question = null;
          resolve(confirmed);
        },
      };
    });
  }

  const addProject = () => {
    const beside = app.adding; // the window may be opened again meanwhile
    return attempt(async () => {
      const id = await Projects.Add();
      if (!id) return;
      await reload();
      startNew(id, beside);
    });
  };

  function addSession() {
    app.adding = false;
    app.picking = true;
  }

  function addBeside() {
    app.adding = true;
    app.picking = true;
  }

  // key is the pane's draft: the project's id, followed by ~n past the first.
  async function create(key: string, choice: Choice) {
    const projectId = projectOf(key);
    let id = '';
    await attempt(async () => {
      const title = choice.title ?? choice.message.split('\n')[0].slice(0, 60);
      const session = await Sessions.Create(
        projectId === noProject ? '' : projectId,
        choice.agentId,
        title,
        choice.allowAll,
        choice.isolate,
      );
      if (session.branch) {
        const parent = app.sessions
          .filter((s) => s.projectId === projectId && !s.branch && !s.archivedAt)
          .sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (parent) await Sessions.SetParent(session.id, parent.id);
      }
      await reload();
      id = session.id;
      if (choice.questionOn !== undefined) await Sessions.SetQuestionOn(id, choice.questionOn);
      // Kept as the session's draft until the agent takes it.
      app.drafts[id] = choice.message;
      app.drafts[key] = '';
      app.attached[id] = choice.files ?? [];
      app.attached[key] = [];
      // Same folder: what was open and not saved goes with the session.
      if (!choice.isolate) moveFiles(projectId, id);
      if (choice.message) app.firstMessages[id] = pendingMessage(choice.message, choice.files);
      started(key, id);
    });
    if (!id || !choice.message) return;
    // Emptied first: a message handed back must not be wiped afterwards.
    const files = app.attached[id];
    app.drafts[id] = '';
    app.attached[id] = [];
    void attempt(async () => {
      try {
        await sendMessage(id, choice.message, files);
      } catch (error) {
        delete app.firstMessages[id];
        app.drafts[id] = choice.message;
        app.attached[id] = files;
        throw error;
      }
    });
  }

  const removeProject = (project: Project) =>
    attempt(async () => {
      const own = app.sessions.filter((s) => s.projectId === project.id);
      const active = own.filter(
        (s) => s.status === 'running' || s.status === 'starting' || s.status === 'waiting_approval',
      ).length;
      const ok = await ask({
        title: texts.removeTitle(project.name),
        body: own.length ? texts.removeWithSessionsBody(own.length, active) : texts.removeBody,
        confirm: texts.remove,
      });
      if (!ok) return;
      for (const s of own) {
        await Sessions.Delete(s.id);
        if (app.selected === s.id) app.selected = '';
      }
      await Projects.Remove(project.id);
      if (projectOf(app.newIn) === project.id) app.newIn = '';
      await reload();
      prune();
    });

  const archive = (session: Session) =>
    attempt(async () => {
      if (session.archivedAt) {
        await Sessions.Unarchive(session.id);
      } else {
        await Sessions.Archive(session.id);
        if (!app.showArchived && app.selected === session.id) app.selected = '';
      }
      await reload();
      prune();
    });

  const remove = (session: Session) =>
    attempt(async () => {
      const loss = await Sessions.DeletePreview(session.id);
      const ok = await ask({
        title: texts.deleteTitle(session.title),
        body: !session.projectId
          ? texts.deleteScratchBody
          : session.branch
            ? texts.deleteBody(session.branch, loss.uncommitted, loss.unpushed)
            : texts.deleteFolderBody,
        confirm: texts.delete,
      });
      if (!ok) return;
      await Sessions.Delete(session.id);
      if (app.selected === session.id) app.selected = '';
      await reload();
      prune();
    });
</script>

<ProjectPicker onpick={(id) => startNew(id, app.adding)} onopen={addProject} onsession={addPane} />
<Sidebar
  onaddsession={addSession}
  onsearch={() => (searchOpen = true)}
  onremove={removeProject}
  onarchive={archive}
  ondelete={remove}
/>
<main bind:this={main} data-luna="main" class={{ gridded: app.panes.length, carded }}>
  <UpdateNotice />
  {#if app.error}
    <div class="banner" role="alert">
      <span>{app.error}</span>
      <button onclick={() => (app.error = '')}>{texts.close}</button>
    </div>
  {/if}
  {#if activePluginView}
    <header data-luna="header">
      <div class="head">
        <h2>{activePluginView.title}</h2>
        <small>{activePluginView.plugin}</small>
      </div>
      <button
        class="quiet icon"
        aria-label={texts.close}
        title={texts.close}
        onclick={closePluginView}
      >
        <Icon name="close" />
      </button>
    </header>
    {#key activePluginView.key}
      <div class="plugin-view" data-luna="plugin-view">
        <PluginPanel panel={activePluginView} />
      </div>
    {/key}
  {:else if app.panes.length}
    <Grid oncreate={create} />
  {:else if selected}
    <header data-luna="header">
      <div class="head">
        <h2>{projectName}</h2>
      </div>
      {#if plugins.buttons.length}
        <div class="plugins">
          {#each plugins.buttons as button (button.key)}
            <button onclick={button.run}>{button.title}</button>
          {/each}
        </div>
      {/if}
      {#if floating && fileCount && !changesOpen}
        <button
          class="pill"
          onclick={() => {
            delete app.dismissedChanges[selected.id];
            app.openChanges = selected.id;
          }}
        >
          <Icon name="diff" />{texts.changesPill(fileCount)}
        </button>
      {/if}
      {#if floating && steps.length && app.hidePlan}
        <button class="pill" onclick={showPlan}>
          <Icon name="check" />{texts.planPill(stepsDone(steps), steps.length)}
        </button>
      {/if}
      {#if app.floatingPlans[selected.id]?.minimized}
        <button
          class="pill"
          title="Abrir painel flutuante do Plano"
          onclick={() => (app.floatingPlans[selected.id].minimized = false)}
        >
          <span
            class={['plan-chip-dot', { loading: !app.floatingPlans[selected.id].ready }]}
            aria-hidden="true"
          ></span>
          {app.floatingPlans[selected.id].ready
            ? 'Plano · Pronto'
            : app.floatingPlans[selected.id].kind === 'plan'
              ? 'Montando plano'
              : 'Preparando perguntas'}
        </button>
      {/if}
      <PanelButtons tab={shownTab} shell={!isTerminal(selected.agentId)} diff ontoggle={toggle} />
      <button
        class="quiet icon"
        aria-label={texts.addPane}
        title={texts.addPane}
        onclick={addBeside}
      >
        <Icon name="grid" />
      </button>
    </header>
    {#key selected.id}
      {#if chat}
        <Conversation session={selected} onterminal={() => showPanel('term')} />
      {:else}
        {#await import('./lib/components/TerminalView.svelte') then { default: TerminalView }}
          <TerminalView session={selected} />
        {/await}
      {/if}
    {/key}
  {:else if project}
    {#if paneProject}
      <div class="corner">
        <PanelButtons tab={shownTab} ontoggle={toggle} />
      </div>
    {/if}
    {#key newKey}
      <NewSession {project} slot={newKey} oncreate={(choice) => create(newKey, choice)} />
    {/key}
  {:else}
    <div class="empty">
      <img data-luna="logo" src={panther} alt="" width="96" height="96" />
      <h1 data-luna="brand-name">Luna</h1>
      <p class="muted">{texts.firstUse}</p>
      <button class="primary" onclick={addProject}>{texts.addProject}</button>
    </div>
  {/if}
  {#if floating && selected}
    <FloatingCards session={selected} />
  {/if}
</main>
{#if selected}
  <!-- Remade when the session moves to a copy: diff and terminal change folder. -->
  {#key `${selected.id} ${selected.branch}`}
    <RightPanel session={selected} />
  {/key}
{:else if paneProject}
  {#key paneProject.id}
    <RightPanel project={paneProject} />
  {/key}
{/if}

<SelfUpdate />
<OnboardingDialog open={app.onboardingOpen} onclose={() => (app.onboardingOpen = false)} />
<svelte:window
  onkeydown={(event) => {
    if (!plugins.modal) return;
    if (event.key === 'Escape') {
      closePluginModal(plugins.modal.key);
      return;
    }
    if (event.key === 'Tab' && pluginModalEl) {
      const focusable = [
        ...pluginModalEl.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => el.offsetParent !== null);
      if (!focusable.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && (active === first || !pluginModalEl.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !pluginModalEl.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }
  }}
/>
{#if plugins.modal}
  {const activeModal = $derived(plugins.modal)}
  <div class="plugin-modal-backdrop" role="presentation">
    <div
      bind:this={pluginModalEl}
      class="plugin-modal"
      role="dialog"
      aria-modal="true"
      aria-label={activeModal.title}
    >
      <header class="plugin-modal-head">
        <h3>{activeModal.title}</h3>
        <button
          bind:this={pluginModalClose}
          class="quiet icon"
          aria-label={texts.close}
          onclick={() => closePluginModal(activeModal.key)}
        >
          <Icon name="close" />
        </button>
      </header>
      {#key activeModal.key}
        <PluginPanel
          panel={{
            title: activeModal.title,
            plugin: activeModal.plugin,
            render: (el) => activeModal.render(el, () => closePluginModal(activeModal.key)),
          }}
        />
      {/key}
    </div>
  </div>
{/if}
{#if mergeUI.history}
  <div class="toast" role="status">
    ✓ Merge concluído · Conversa arquivada
    <button
      class="quiet"
      onclick={() => {
        app.showArchived = true;
        show(mergeUI.history);
        mergeUI.history = '';
      }}
    >
      Ver histórico
    </button>
  </div>
{:else if plugins.toast}
  <p class="toast" role="status">{plugins.toast}</p>
{/if}
{#if question}
  <ConfirmDialog {...question} onanswer={question.answer} />
{/if}
{#if quitting}
  <ConfirmDialog
    title={texts.quitTitle}
    body={texts.quitBody(unsaved.join(', '))}
    confirm={texts.quitConfirm}
    onanswer={(yes) => {
      quitting = false;
      if (yes) void Window.Quit();
    }}
  />
{/if}
{#if app.settingsOpen}
  {#await import('./lib/components/SettingsDialog.svelte') then { default: SettingsDialog }}
    <SettingsDialog />
  {/await}
{/if}
{#if luna.whatsNewOpen}
  <WhatsNewDialog />
{/if}
{#if app.usageOpen}
  {#await import('./lib/components/UsageDialog.svelte') then { default: UsageDialog }}
    <UsageDialog />
  {/await}
{/if}
{#if searchOpen}
  {#await import('./lib/components/SearchDialog.svelte') then { default: SearchDialog }}
    <SearchDialog onclose={() => (searchOpen = false)} />
  {/await}
{/if}

<style>
  .plugins {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 6px;
    margin-left: auto;
  }
  .toast {
    position: fixed;
    top: 16px;
    left: 50%;
    z-index: 20;
    max-width: 60vw;
    padding: 8px 14px;
    background: var(--raise);
    border-radius: 10px;
    box-shadow:
      0 0 0 1px var(--line),
      var(--shadow);
    transform: translateX(-50%);
  }
  /* A theme's picture, behind what the conversation draws. */
  main::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    background: var(--wallpaper, none) center / cover no-repeat;
    opacity: var(--wallpaper-opacity, 0.25);
    pointer-events: none;
  }
  main {
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    margin: 8px 8px 8px 0;
    overflow: hidden;
    background: var(--surface);
    border-radius: 18px;
  }
  /* The conversation makes room for the floating cards (Conversation.svelte). */
  main.carded {
    --cards: 296px;
  }
  /* The panes are the cards. */
  main.gridded {
    overflow: visible;
    background: none;
    border-radius: 0;
  }
  main.gridded::before {
    display: none;
  }
  .corner {
    position: absolute;
    top: 12px;
    right: 14px;
    z-index: 2;
    display: flex;
    gap: 6px;
  }
  header button.pill {
    gap: 6px;
    min-height: 28px;
    padding: 0 11px;
    font-size: 12.5px;
    font-weight: 400;
    white-space: nowrap;
    border-radius: 999px;
  }
  header button.pill :global(svg) {
    width: 14px;
    height: 14px;
  }
  header {
    display: flex;
    flex: none;
    align-items: center;
    gap: 6px;
    height: 54px;
    padding: 0 14px 0 24px;
  }
  .head {
    flex: 1;
    min-width: 0;
  }
  h2,
  small {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  h2 {
    font-size: 14px;
    font-weight: 600;
  }
  small {
    color: var(--muted);
    font-size: 12px;
  }
  .banner {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 8px 14px 8px 20px;
    color: var(--error);
    border-bottom: 1px solid var(--line);
  }
  .empty {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 16px;
  }
  .empty h1 {
    font-size: 24px;
    letter-spacing: -0.02em;
  }
  .plugin-view {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding: 0 14px 8px;
  }
  .plugin-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(0, 0, 0, 0.45);
  }
  .plugin-modal {
    width: min(560px, 100%);
    max-height: min(80vh, 640px);
    display: flex;
    flex-direction: column;
    padding: 14px;
    border-radius: 14px;
    background: var(--canvas);
    border: 1px solid var(--line);
    box-shadow: var(--shadow);
  }
  .plugin-modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 4px;
  }
  .plugin-modal-head h3 {
    font-size: 14px;
    font-weight: 600;
  }
  .plan-chip-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--done);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--done) 20%, transparent);
  }
  .plan-chip-dot.loading {
    background: var(--moon);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--moon) 20%, transparent);
  }
</style>
