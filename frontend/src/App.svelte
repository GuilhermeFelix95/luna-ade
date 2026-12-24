<script lang="ts">
  import { onMount } from 'svelte';
  import { Projects, Sessions, Window } from '../bindings/luna/internal/app';
  import type { Project, Session } from '../bindings/luna/internal/core';
  import ChangesPanel from './lib/components/ChangesPanel.svelte';
  import Conversation from './lib/components/Conversation.svelte';
  import SettingsDialog from './lib/components/SettingsDialog.svelte';
  import ConfirmDialog from './lib/components/ConfirmDialog.svelte';
  import NewSessionDialog from './lib/components/NewSessionDialog.svelte';
  import Sidebar from './lib/components/Sidebar.svelte';
  import TerminalView from './lib/components/TerminalView.svelte';
  import { app, attempt, listen, loadLayout, loadPreferences, reload } from './lib/state.svelte.ts';
  import { texts } from './lib/texts.ts';

  interface Question {
    title: string;
    body: string;
    detail?: string;
    confirm: string;
    cancellable?: boolean;
    answer: (confirmed: boolean) => void;
  }

  let question = $state<Question | null>(null);
  let creating = $state<string | null>(null); // project preselected

  const selected = $derived(app.sessions.find((s) => s.id === app.selected));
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

  // Lets the previous dialog close before the next one opens.
  const next = () => new Promise((resolve) => setTimeout(resolve));

  async function trust(project: Project): Promise<boolean> {
    if (project.trustedAt) return true;
    const trusted = await ask({
      title: texts.trustTitle(project.name),
      detail: project.path,
      body: texts.trustBody,
      confirm: texts.trust,
    });
    if (!trusted) return false;
    await Projects.Trust(project.id);
    await reload();
    await next();
    await ask({
      title: texts.isolationTitle,
      body: texts.isolationBody,
      confirm: texts.understood,
      cancellable: false,
    });
    return true;
  }

  const addProject = () =>
    attempt(async () => {
      let picked = await Projects.Add();
      if (picked.needsInit) {
        const init = await ask({
          title: texts.initTitle,
          detail: picked.needsInit,
          body: texts.initBody,
          confirm: texts.init,
        });
        if (!init) return;
        picked = await Projects.Init();
        await next();
      }
      await reload();
      const project = app.projects.find((p) => p.id === picked.projectId);
      if (project) await trust(project);
    });

  function addSession() {
    creating = selected?.projectId ?? app.projects[0]?.id ?? null;
  }

  const create = (
    choice: { projectId: string; agentId: string; title: string; allowAll: boolean } | null,
  ) => {
    creating = null;
    const project = app.projects.find((p) => p.id === choice?.projectId);
    if (!choice || !project) return;
    void attempt(async () => {
      await next();
      if (!(await trust(project))) return;
      const session = await Sessions.Create(
        project.id,
        choice.agentId,
        choice.title,
        choice.allowAll,
      );
      await reload();
      app.selected = session.id;
    });
  };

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
        body: texts.deleteBody(session.branch, loss.uncommitted, loss.unpushed),
        confirm: texts.delete,
      });
      if (!ok) return;
      await Sessions.Delete(session.id);
      app.selected = '';
      await reload();
    });
</script>

<Sidebar onaddproject={addProject} onaddsession={addSession} onremove={removeProject} />
<main>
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
          {agentKind(selected.agentId)}, {selected.branch}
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
  {:else if !app.projects.length}
    <div class="empty">
      <p>{texts.firstUse}</p>
      <button class="primary" onclick={addProject}>{texts.addProject}</button>
    </div>
  {:else}
    <div class="empty">
      <p>{texts.noSession}</p>
      <button class="primary" onclick={addSession}>{texts.plusSession}</button>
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
{#if creating !== null}
  <NewSessionDialog projects={app.projects} initial={creating} onanswer={create} />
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
  }
  header {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 56px;
    flex: none;
    padding: 0 14px;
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
  }
  .meta {
    font-size: 12px;
    color: var(--muted);
  }
  .tabs {
    display: flex;
    gap: 4px;
    flex: none;
    padding: 0 4px;
    border-bottom: 1px solid var(--line);
  }
  .tabs button {
    background: none;
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    padding: 8px 10px;
  }
  .tabs button[aria-selected='true'] {
    border-bottom-color: var(--accent);
    font-weight: 600;
  }
  .banner {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 8px 14px;
    color: var(--error);
    border-bottom: 1px solid var(--line);
  }
  .empty {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
  }
</style>
