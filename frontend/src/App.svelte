<script lang="ts">
  import { isTerminal } from './lib/view.ts';
  import { playNoticeSound } from './lib/sound.ts';
  import { onMount } from 'svelte';
  import { Events } from '@wailsio/runtime';
  import { Projects, Sessions, Window } from '../bindings/luna/internal/app';
  import type { Project, Session } from '../bindings/luna/internal/core';
  import RightPanel from './lib/components/RightPanel.svelte';
  import Conversation from './lib/components/Conversation.svelte';
  import SettingsDialog from './lib/components/SettingsDialog.svelte';
  import ConfirmDialog from './lib/components/ConfirmDialog.svelte';
  import { unsavedFiles } from './lib/edits.ts';
  import Grid from './lib/components/Grid.svelte';
  import Icon from './lib/components/Icon.svelte';
  import { projectOf } from './lib/grid.ts';
  import { addPane, prune, restorePanes, show, started, startNew } from './lib/grid.svelte.ts';
  import NewSession, { type Choice } from './lib/components/NewSession.svelte';
  import ProjectPicker from './lib/components/ProjectPicker.svelte';
  import SearchDialog from './lib/components/SearchDialog.svelte';
  import Sidebar from './lib/components/Sidebar.svelte';
  import SelfUpdate from './lib/components/SelfUpdate.svelte';
  import UpdateNotice from './lib/components/UpdateNotice.svelte';
  import UsageDialog from './lib/components/UsageDialog.svelte';
  import { loadPlugins, plugins, sendMessage } from './lib/plugins/plugins.svelte.ts';
  import {
    app,
    attempt,
    listen,
    loadLayout,
    loadPreferences,
    moveFiles,
    reload,
    showPanel,
  } from './lib/state.svelte.ts';
  import { texts } from './lib/texts.ts';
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

  // Closing the window with files not saved asks first.
  const unsaved = $derived(unsavedFiles(app.edits, [...app.sessions, ...app.projects]));
  let quitting = $state(false);
  let searchOpen = $state(false);
  $effect(() => {
    const any = unsaved.length > 0;
    void Window.SetUnsaved(any);
  });
  onMount(() => Events.On('window.unsaved', () => (quitting = true)));
  // A notice was clicked.
  onMount(() => Events.On('session.open', ({ data }) => show(data.sessionId)));
  onMount(() => Events.On('notify.sound', ({ data }) => playNoticeSound(data?.kind)));

  onMount(() => {
    const off = listen();
    void attempt(async () => {
      await Promise.all([reload(), loadLayout()]);
      await restorePanes(); // once it is known what still exists
    });
    void attempt(loadPreferences);
    const onFocus = () => void attempt(loadPreferences);
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchOpen = !searchOpen;
      }
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('keydown', onKeyDown);
    requestAnimationFrame(() => {
      void Window.Ready();
      void loadUsage(); // ready before the dialog is asked for
      void loadPlugins();
    });
    return () => {
      window.removeEventListener('focus', onFocus);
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
      await reload();
      id = session.id;
      if (choice.questionOn) await Sessions.SetQuestionOn(id, true);
      // Kept as the session's draft until the agent takes it.
      app.drafts[id] = choice.message;
      app.drafts[key] = '';
      app.attached[id] = choice.files ?? [];
      app.attached[key] = [];
      // Same folder: what was open and not saved goes with the session.
      if (!choice.isolate) moveFiles(projectId, id);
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
        app.drafts[id] = choice.message;
        app.attached[id] = files;
        throw error;
      }
    });
  }

  const removeProject = (project: Project) =>
    attempt(async () => {
      const ok = await ask({
        title: texts.removeTitle(project.name),
        body: texts.removeBody,
        confirm: texts.remove,
      });
      if (!ok) return;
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
<main data-luna="main" class={{ alone: !selected && !paneProject, gridded: app.panes.length }}>
  <UpdateNotice />
  {#if app.error}
    <div class="banner" role="alert">
      <span>{app.error}</span>
      <button onclick={() => (app.error = '')}>{texts.close}</button>
    </div>
  {/if}
  {#if app.panes.length}
    <Grid oncreate={create} />
  {:else if selected}
    <header data-luna="header">
      <div class="head">
        <h2>{selected.title}</h2>
      </div>
      {#if plugins.buttons.length}
        <div class="plugins">
          {#each plugins.buttons as button (button.key)}
            <button onclick={button.run}>{button.title}</button>
          {/each}
        </div>
      {/if}
      <button
        class="quiet icon"
        aria-label={texts.addPane}
        title={texts.addPane}
        onclick={addBeside}
      >
        <Icon name="plus" />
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
    {#key newKey}
      <NewSession {project} slot={newKey} oncreate={(choice) => create(newKey, choice)} />
    {/key}
  {:else}
    <div class="empty">
      <p>{texts.firstUse}</p>
      <button class="primary" onclick={addProject}>{texts.addProject}</button>
    </div>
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
{#if plugins.toast}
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
  <SettingsDialog />
{/if}
{#if app.usageOpen}
  <UsageDialog />
{/if}
{#if searchOpen}
  <SearchDialog onclose={() => (searchOpen = false)} />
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
    margin-top: 8px;
    overflow: hidden;
    background: var(--surface);
    border-radius: 14px;
    box-shadow: var(--shadow);
  }
  .alone {
    margin-right: 8px;
  }
  /* The panes are the cards; the room of the closed side bar stays theirs. */
  main.gridded {
    overflow: visible;
    background: none;
    border-radius: 0;
    box-shadow: none;
  }
  main.gridded::before {
    display: none;
  }
  main.gridded.alone {
    margin-right: 44px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 48px;
    flex: none;
    padding: 0 12px 0 20px;
    border-bottom: 1px solid var(--line);
  }
  .head {
    display: flex;
    align-items: center;
    gap: 12px;
    flex: 1;
    min-width: 0;
  }
  h2 {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: 13.5px;
    font-weight: 600;
    letter-spacing: -0.01em;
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
    gap: 14px;
  }
</style>
