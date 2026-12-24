<script lang="ts">
  import { onMount } from 'svelte';
  import { Projects, Sessions, Window } from '../bindings/luna/internal/app';
  import type { Project, Session } from '../bindings/luna/internal/core';
  import ChangesPanel from './lib/components/ChangesPanel.svelte';
  import Conversation from './lib/components/Conversation.svelte';
  import SettingsDialog from './lib/components/SettingsDialog.svelte';
  import ConfirmDialog from './lib/components/ConfirmDialog.svelte';
  import NewSession, { type Choice } from './lib/components/NewSession.svelte';
  import Sidebar from './lib/components/Sidebar.svelte';
  import TerminalView from './lib/components/TerminalView.svelte';
  import { app, attempt, listen, loadLayout, loadPreferences, reload } from './lib/state.svelte.ts';
  import { texts } from './lib/texts.ts';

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
    selected ? undefined : (app.projects.find((p) => p.id === app.newIn) ?? app.projects[0]),
  );
  const chat = $derived(!!selected && selected.agentId !== 'claude-terminal');
  const stoppable = $derived(
    ['starting', 'running', 'waiting_approval'].includes(selected?.status ?? ''),
  );
  // Each session opens on its conversation, unless its terminal was chosen.
  let terminalOf = $state('');
  const tab = $derived(terminalOf === app.selected ? 'term' : 'chat');
  const agentKind = (id: string) => texts.agentKind[id as keyof typeof texts.agentKind];

  onMount(() => {
    const off = listen();
    void attempt(reload);
    void attempt(loadPreferences);
    void attempt(loadLayout);
    requestAnimationFrame(() => void Window.Ready());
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

  function addSession() {
    app.newIn = selected?.projectId ?? project?.id ?? '';
  }

  async function create(projectId: string, choice: Choice) {
    let id = '';
    await attempt(async () => {
      const title = choice.message.split('\n')[0].slice(0, 60);
      const session = await Sessions.Create(
        projectId,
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
      app.selected = id;
      app.newIn = '';
    });
    if (!id || !choice.message) return;
    void attempt(async () => {
      await Sessions.Prompt(id, choice.message);
      app.drafts[id] = '';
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
        if (!app.showArchived) app.selected = '';
      }
      await reload();
    });

  const remove = (session: Session) =>
    attempt(async () => {
      const loss = await Sessions.DeletePreview(session.id);
      const ok = await ask({
        title: texts.deleteTitle(session.title),
        body: session.branch
          ? texts.deleteBody(session.branch, loss.uncommitted, loss.unpushed)
          : texts.deleteFolderBody,
        confirm: texts.delete,
      });
      if (!ok) return;
      await Sessions.Delete(session.id);
      app.selected = '';
      await reload();
    });
</script>

<Sidebar onaddproject={addProject} onaddsession={addSession} onremove={removeProject} />
<main class={{ alone: !selected }}>
  {#if app.error}
    <div class="banner" role="alert">
      <span>{app.error}</span>
      <button onclick={() => (app.error = '')}>{texts.close}</button>
    </div>
  {/if}
  {#if selected}
    <header>
      <div class="head">
        <h2>{selected.title}</h2>
        <div class="meta">
          {#if selected.allowAll}<strong class="danger">{texts.allowAll}</strong>,{/if}
          {agentKind(selected.agentId)},
          {selected.branch ? texts.inCopy(selected.branch) : texts.inFolder}
        </div>
      </div>
      <button
        disabled={!stoppable}
        onclick={() =>
          attempt(() => (chat ? Sessions.Cancel(selected.id) : Sessions.Stop(selected.id)))
        }
      >
        {texts.stop}
      </button>
      <button class="quiet" onclick={() => archive(selected)}>
        {selected.archivedAt ? texts.unarchive : texts.archive}
      </button>
      <button class="quiet" onclick={() => remove(selected)}>{texts.delete}</button>
    </header>
    {#if chat}
      <div class="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'chat'} onclick={() => (terminalOf = '')}>
          {texts.chat}
        </button>
        <button
          role="tab"
          aria-selected={tab === 'term'}
          onclick={() => (terminalOf = selected.id)}
        >
          {texts.terminal}
        </button>
      </div>
    {/if}
    {#key selected.id}
      {#if chat && tab === 'chat'}
        <Conversation session={selected} onterminal={() => (terminalOf = selected.id)} />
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
  {#key selected.id}
    <ChangesPanel session={selected} />
  {/key}
{/if}

{#if question}
  <ConfirmDialog {...question} onanswer={question.answer} />
{/if}
{#if app.settingsOpen}
  <SettingsDialog />
{/if}

<style>
  .danger {
    color: var(--error);
  }
  main {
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
  .tabs {
    display: flex;
    gap: 2px;
    align-self: flex-start;
    flex: none;
    margin: 10px 20px 0;
    padding: 3px;
    background: var(--raise);
    border-radius: 10px;
  }
  .tabs button {
    min-height: 24px;
    background: none;
    color: var(--muted);
  }
  .tabs button[aria-selected='true'] {
    background: var(--surface);
    color: var(--text);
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
