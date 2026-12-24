<script lang="ts">
  import { isTerminal } from './lib/view.ts';
  import { onMount } from 'svelte';
  import { Events } from '@wailsio/runtime';
  import { Projects, Sessions, Window } from '../bindings/luna/internal/app';
  import type { Project, Session } from '../bindings/luna/internal/core';
  import RightPanel from './lib/components/RightPanel.svelte';
  import Conversation from './lib/components/Conversation.svelte';
  import SettingsDialog from './lib/components/SettingsDialog.svelte';
  import ConfirmDialog from './lib/components/ConfirmDialog.svelte';
  import { unsavedFiles } from './lib/edits.ts';
  import NewSession, { type Choice } from './lib/components/NewSession.svelte';
  import ProjectPicker from './lib/components/ProjectPicker.svelte';
  import Sidebar from './lib/components/Sidebar.svelte';
  import UpdateNotice from './lib/components/UpdateNotice.svelte';
  import UsageDialog from './lib/components/UsageDialog.svelte';
  import { loadPlugins, plugins, sendMessage } from './lib/plugins/plugins.svelte.ts';
  import TerminalView from './lib/components/TerminalView.svelte';
  import {
    app,
    attempt,
    listen,
    loadLayout,
    loadPreferences,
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
      : app.newIn === noProject
        ? projectless(noProject, texts.noProject)
        : (app.projects.find((p) => p.id === app.newIn) ?? app.projects[0]),
  );
  const chat = $derived(!!selected && !isTerminal(selected.agentId));
  const agentKind = (id: string) => texts.agentKind[id as keyof typeof texts.agentKind];

  // Closing the window with files not saved asks first.
  const unsaved = $derived(unsavedFiles(app.edits, app.sessions));
  let quitting = $state(false);
  $effect(() => {
    const any = unsaved.length > 0;
    void Window.SetUnsaved(any);
  });
  onMount(() => Events.On('window.unsaved', () => (quitting = true)));

  onMount(() => {
    const off = listen();
    void attempt(reload);
    void attempt(loadPreferences);
    void attempt(loadLayout);
    requestAnimationFrame(() => {
      void Window.Ready();
      void loadUsage(); // ready before the dialog is asked for
      void loadPlugins();
    });
    return off;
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

  const addProject = () =>
    attempt(async () => {
      const id = await Projects.Add();
      if (!id) return;
      await reload();
      app.newIn = id;
    });

  const addSession = () => (app.picking = true);

  async function create(projectId: string, choice: Choice) {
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
      // Kept as the session's draft until the agent takes it.
      app.drafts[id] = choice.message;
      app.drafts[projectId] = '';
      app.attached[id] = choice.files ?? [];
      app.attached[projectId] = [];
      app.selected = id;
      app.newIn = '';
    });
    if (!id || !choice.message) return;
    void attempt(async () => {
      await sendMessage(id, choice.message, app.attached[id]);
      app.drafts[id] = '';
      app.attached[id] = [];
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
      await reload();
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
    });
</script>

<ProjectPicker onpick={(id) => (app.newIn = id)} onopen={addProject} />
<Sidebar onaddsession={addSession} onremove={removeProject} onarchive={archive} ondelete={remove} />
<main data-luna="main" class={{ alone: !selected }}>
  <UpdateNotice />
  {#if app.error}
    <div class="banner" role="alert">
      <span>{app.error}</span>
      <button onclick={() => (app.error = '')}>{texts.close}</button>
    </div>
  {/if}
  {#if selected}
    <header data-luna="header">
      <div class="head">
        <h2>{selected.title}</h2>
        <div class="meta">
          {#if selected.allowAll}<strong class="danger">{texts.allowAll}</strong>,{/if}
          {agentKind(selected.agentId)},
          {!selected.projectId
            ? texts.withoutProject
            : selected.branch
              ? texts.inCopy(selected.branch)
              : texts.inFolder}
        </div>
      </div>
      {#if plugins.buttons.length}
        <div class="plugins">
          {#each plugins.buttons as button (button.key)}
            <button onclick={button.run}>{button.title}</button>
          {/each}
        </div>
      {/if}
    </header>
    {#key selected.id}
      {#if chat}
        <Conversation session={selected} onterminal={() => showPanel('term')} />
      {:else}
        <TerminalView session={selected} />
      {/if}
    {/key}
  {:else if project}
    {#key project.id}
      <NewSession {project} oncreate={(choice) => create(project.id, choice)} />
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
{/if}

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
  .danger {
    color: var(--error);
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
  header {
    display: flex;
    align-items: center;
    gap: 2px;
    height: 52px;
    flex: none;
    padding: 0 12px 0 20px;
    border-bottom: 1px solid var(--line);
  }
  .head {
    flex: 1;
    min-width: 0;
  }
  h2,
  .meta {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  h2 {
    font-size: 14px;
    font-weight: 600;
  }
  .meta {
    font-size: 11.5px;
    color: var(--muted);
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
