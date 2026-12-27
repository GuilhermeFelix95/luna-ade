<script lang="ts">
  import { untrack } from 'svelte';
  import { Plugins, Sessions } from '../../../bindings/luna/internal/app';
  import type { Attached, Project } from '../../../bindings/luna/internal/core';
  import type { Folder } from '../../../bindings/luna/internal/services';
  import { app, choose, attempt, loadConnections } from '../state.svelte.ts';
  import { pluginDriverName, plugins } from '../plugins/plugins.svelte.ts';
  import { waker } from '../wake.ts';
  import { texts } from '../texts.ts';
  import {
    blockedReason,
    connectionKey,
    errorText,
    missingCli,
    providerEntries,
    providerIds,
    terminalAgent,
  } from '../view.ts';
  import { noProject } from '../projects.ts';
  import { marked } from '../attachments.ts';
  import Panther from './Panther.svelte';
  import PrepButton from './PrepButton.svelte';
  import Attachments from './Attachments.svelte';
  import BranchPicker from './BranchPicker.svelte';
  import CommandMenu from './CommandMenu.svelte';
  import FolderButton from './FolderButton.svelte';
  import FirstCommitDialog from './FirstCommitDialog.svelte';
  import Icon from './Icon.svelte';
  import AgentPicker from './AgentPicker.svelte';
  import Picker from './Picker.svelte';
  import VoiceButton from './VoiceButton.svelte';

  export interface Choice {
    agentId: string;
    message: string;
    files?: Attached[];
    allowAll: boolean;
    isolate: boolean;
    questionOn?: boolean;
    title?: string; // a terminal session has no message to take it from
  }

  // The parent recreates this component for each project.
  let {
    project,
    oncreate,
    slot,
    focused = true,
  }: {
    project: Project;
    oncreate: (choice: Choice) => Promise<void>;
    slot?: string; // the pane's draft, when a project has more than one
    focused?: boolean;
  } = $props();

  const draft = untrack(() => slot ?? project.id);
  // Its own, so that a choice in one pane does not change another.
  let own = $state(untrack(() => app.choices.agent));
  let allowAll = $state(untrack(() => app.choices.allowAll));

  function pickAgent(agent: string) {
    own = agent;
    choose({ agent });
  }

  function pickPermission(all: boolean) {
    allowAll = all;
    choose({ allowAll: all });
  }

  const term = $derived((app.kinds[slot ?? project.id] ?? app.openAs) === 'term');
  const isPluginDriver = (id: string) => !term && plugins.drivers.some((d) => d.id === id);
  const allProviders = $derived(
    term ? providerIds : [...providerIds, ...plugins.drivers.map((d) => d.id)],
  );
  const reason = $derived(term ? missingCli : blockedReason);
  const installed = (id: string) => isPluginDriver(id) || !reason(id, app.preferences);

  // What was picked last is proposed again; before any pick, the provider of the
  // last session, asking for permission.
  const last = untrack(() => app.sessions.at(-1)?.agentId);
  const picked = $derived(
    allProviders.find((id) => id === own) ??
      allProviders.find((id) => id === last || terminalAgent(id) === last) ??
      'claude-acp',
  );
  const providerLabel = (id: string) =>
    texts.providers[id as keyof typeof texts.providers] || pluginDriverName(id) || id;
  const commandLabel = (id: string) =>
    texts.commandName[id as keyof typeof texts.commandName] ?? id;
  const agentId = $derived(installed(picked) ? picked : (allProviders.find(installed) ?? picked));
  const permission = $derived(allowAll ? 'all' : 'ask');
  let worktreePlugin = $state(false);
  let questionOn = $state(false);
  $effect(() => {
    void attempt(async () => {
      const official = (await Plugins.OfficialList()) ?? [];
      questionOn = official.some((p) => p.id === 'luna-plan' && p.enabled);
    });
  });
  let folder = $state.raw<Folder | null>(null);
  // Ticked by the worktree plugin; the user may untick it.
  let isolate = $derived(worktreePlugin && !!folder?.canIsolate);
  $effect(() => {
    void attempt(async () => {
      const list = (await Plugins.List()) ?? [];
      worktreePlugin = list.some((p) => p.id === 'worktree-por-conversa' && p.enabled);
    });
  });
  let creating = $state(false);
  let failure = $state('');
  let attachments = $state<ReturnType<typeof Attachments>>();
  let field = $state<HTMLTextAreaElement>();
  let menu = $state<ReturnType<typeof CommandMenu>>();

  const blocked = $derived(isPluginDriver(agentId) ? '' : reason(agentId, app.preferences));
  // OpenCode also runs providers that need no login of its own.
  const loggedOut = $derived(
    !term &&
      !isPluginDriver(agentId) &&
      agentId !== 'opencode-acp' &&
      agentId !== 'luna-native' &&
      app.connections[connectionKey(agentId)] === 'disconnected',
  );
  const message = $derived(app.drafts[draft]?.trim() ?? '');
  const ready = $derived(!creating && !project.missing && !!message && !blocked && !loggedOut);

  // Asked again when Settings closes: the user may have logged in there.
  $effect(() => {
    if (!app.settingsOpen) void attempt(loadConnections);
  });

  const none = $derived(project.id === noProject);

  $effect(() => {
    const id = project.id;
    if (id === noProject) return;
    void attempt(async () => (folder = await Sessions.Inspect(id)));
  });

  // The chosen agent is opened before the message is written. A new choice asks
  // for another one, which replaces it.
  const wake = $derived.by(() => {
    const [id, agent, all, copy] = [project.id, agentId, allowAll, isolate];
    const skip = term || id === noProject || project.missing || !!blocked || loggedOut;
    return waker(() => (skip ? Promise.resolve() : Sessions.WakeNew(id, agent, all, copy)));
  });
  $effect(() => wake());

  const canCopy = $derived(!!folder && (folder.canIsolate || folder.needsCommit));
  // Set while the first commit is being asked about.
  let asking = $state<(made: boolean) => void>();

  // Whether to go on: a copy of a project with no commit needs one first.
  async function committed() {
    if (!isolate || !folder?.needsCommit) return true;
    const made = await new Promise<boolean>((resolve) => (asking = resolve));
    asking = undefined;
    if (made) folder = await Sessions.Inspect(project.id);
    return made;
  }

  async function create() {
    if (!ready) return;
    creating = true;
    if (!(await committed())) return void (creating = false);
    await oncreate({
      agentId,
      message,
      files: marked(message, app.attached[draft] ?? []),
      allowAll: permission === 'all',
      isolate: isolate && !!folder?.canIsolate,
      questionOn,
    });
    creating = false;
  }

  async function openTerminal() {
    if (creating || blocked || project.missing) return;
    creating = true;
    if (!(await committed())) return void (creating = false);
    const time = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    await oncreate({
      agentId: terminalAgent(agentId),
      message: '',
      title: `${providerLabel(agentId)}, ${time}`,
      allowAll: false,
      isolate: isolate && !!folder?.canIsolate,
    });
    creating = false;
  }

  const MAX_COMPOSER_HEIGHT = 160;
  $effect(() => {
    void app.drafts[draft];
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, MAX_COMPOSER_HEIGHT)}px`;
  });

  function onkeydown(event: KeyboardEvent) {
    if (menu?.key(event)) return;
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void create();
    }
  }
</script>

{#snippet tree()}
  <label
    class={['chip', 'tree', 'icon-only', { on: isolate }]}
    title={
      none
        ? texts.noProjectNoCopy
        : folder?.needsCommit
          ? texts.needsCommit
          : folder?.canIsolate
            ? `${texts.worktree} — ${texts.copyHint}`
            : texts.errors.no_commits
    }
  >
    <input type="checkbox" bind:checked={isolate} disabled={!canCopy} aria-label={texts.isolate} />
    <Icon name="copy" />
  </label>
  {#if isolate && canCopy}<PrepButton projectId={project.id} />{/if}
{/snippet}

{#snippet folderChips()}
  <FolderButton name={project.name} />
  {@render tree()}
  {#if !none}
    <BranchPicker projectId={project.id} onfail={(error) => (failure = errorText(error))} />
  {/if}
{/snippet}

{#if asking}
  <FirstCommitDialog projectId={project.id} moving={false} onanswer={asking} />
{/if}

<div class="page">
  <div data-luna="new-session" class="box">
    <div class="mascot"><Panther size={72} /></div>
    <h2>
      {#if term}
        {none ? texts.whichCliFree : texts.whichCli(project.name)}
      {:else}
        {none ? texts.whatToDoFree : texts.whatToDo(project.name)}
      {/if}
    </h2>
    {#if failure}<p class="danger" role="alert">{failure}</p>{/if}
    {#if term}
      <div class="card">
        <div class="bar">
          <div class="controls">
            <Picker
              label={texts.cli}
              value={agentId}
              shown={providerLabel(agentId)}
              entries={providerEntries(app.preferences, missingCli)}
              onpick={pickAgent}
              onsetup={() => (app.settingsOpen = true)}
            />
            <code class="muted">{commandLabel(agentId)}</code>
          </div>
          <button class="primary" disabled={creating || !!blocked} onclick={openTerminal}>
            {texts.openTerminal}
          </button>
        </div>
      </div>
    {:else}
      <div class="card" id={`attach-${draft}`} data-file-drop-target data-drop={texts.dropToAttach}>
        {#if !blocked}
          <CommandMenu bind:this={menu} {agentId} {field} bind:text={app.drafts[draft]} />
        {/if}
        {#key draft}
          <Attachments bind:this={attachments} {draft} {field} />
        {/key}
        <!-- svelte-ignore a11y_autofocus -->
        <textarea
          bind:this={field}
          onpaste={(event) => attachments?.paste(event)}
          oninput={() => wake()}
          autofocus={focused}
          aria-label={texts.message}
          placeholder={texts.describeHere}
          bind:value={app.drafts[draft]}
          {onkeydown}
        ></textarea>
        <div class="bar">
          <div class="controls">
            <button
              class="quiet icon"
              aria-label={texts.attach}
              title={texts.attach}
              onclick={() => attachments?.pick()}
            >
              <Icon name="clip" />
            </button>
            <VoiceButton
              hint={none ? '' : project.name}
              disabled={creating}
              ontranscript={(spoken) => {
                const current = app.drafts[draft] ?? '';
                const sep = current && !/\s$/.test(current) ? ' ' : '';
                app.drafts[draft] = `${current}${sep}${spoken}`;
                field?.focus();
                wake();
              }}
              onfail={(text) => (failure = text)}
            />
            <AgentPicker
              {agentId}
              onprovider={(id) => {
                pickAgent(id);
                failure = '';
              }}
              onfail={(text) => (failure = text)}
            />
            <fieldset class="seg">
              <legend class="hidden">{texts.permissions}</legend>
              <label title={texts.askPermission}>
                <input
                  type="radio"
                  name={`permission-${draft}`}
                  checked={permission === 'ask'}
                  onchange={() => pickPermission(false)}
                  aria-label={texts.askPermission}
                />
                <Icon name="shield" />
              </label>
              <label class="all" title={texts.allowAll}>
                <input
                  type="radio"
                  name={`permission-${draft}`}
                  checked={permission === 'all'}
                  onchange={() => pickPermission(true)}
                  aria-label={texts.allowAll}
                />
                <Icon name="zap" />
              </label>
            </fieldset>
            {@render folderChips()}
            <label
              class={['chip', 'tree', 'icon-only', { on: questionOn }]}
              title={questionOn ? texts.questionToggleOn : texts.questionToggleOff}
            >
              <input
                type="checkbox"
                bind:checked={questionOn}
                aria-label={questionOn ? texts.questionToggleOn : texts.questionToggleOff}
              />
              <Icon name="question" />
            </label>
          </div>
          <button
            class="primary send"
            aria-label={texts.send}
            title={texts.send}
            disabled={!ready}
            onclick={create}
          >
            <Icon name="up" />
          </button>
        </div>
      </div>
    {/if}
    {#if term}
      <div class="under">{@render folderChips()}</div>
    {/if}
    {#if project.missing}<p class="danger">{texts.missingFolder}</p>{/if}
    {#if blocked}
      <p class="danger">
        {blocked}
        <button onclick={() => (app.settingsOpen = true)}>{texts.openSettings}</button>
      </p>
    {:else if loggedOut}
      <p class="danger">
        {texts.noLogin(providerLabel(agentId))}
        {#if agentId === 'claude-acp'}
          {texts.runClaudeLogin}
        {:else}
          <button onclick={() => (app.settingsOpen = true)}>{texts.connect}</button>
        {/if}
      </p>
    {/if}
  </div>
</div>

<style>
  .page {
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 20px;
  }
  .box {
    display: grid;
    gap: 18px;
    width: 100%;
    max-width: 720px;
    margin: auto;
    text-align: center;
  }
  .mascot {
    width: fit-content;
    margin: 0 auto;
  }
  h2 {
    font-size: 24px;
    font-weight: 600;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
  }
  /* The same floating box of the conversation (ChatComposer.svelte). */
  .card {
    position: relative;
    padding: 12px 12px 10px 14px;
    text-align: left;
    background: var(--raise);
    border-radius: 22px;
    box-shadow:
      0 0 0 1px var(--line),
      0 16px 40px -18px #000c;
    container-type: inline-size;
  }
  .card:focus-within {
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--accent) 65%, var(--line)),
      0 16px 40px -18px #000c;
  }
  textarea {
    width: 100%;
    min-height: 52px;
    max-height: 160px;
    overflow-y: auto;
    padding: 0 4px 8px;
    resize: none;
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    outline: 0;
  }
  .bar {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .controls {
    display: flex;
    flex: 1;
    gap: 4px;
    align-items: center;
    min-width: 0;
  }
  .seg {
    display: flex;
    padding: 0;
    border: 0;
    background: var(--surface);
    border-radius: 999px;
  }
  .hidden,
  input {
    position: absolute;
    opacity: 0;
    width: 1px;
  }
  .seg label {
    display: flex;
    align-items: center;
    justify-content: center;
    /* The whole pill is clickable: the gap around the highlight is border. */
    width: 36px;
    height: 30px;
    border: 3px solid transparent;
    background-clip: padding-box;
    border-radius: 999px;
    color: var(--muted);
    cursor: pointer;
  }
  .seg label:has(input:checked) {
    background-color: var(--raise);
    color: var(--accent);
  }
  .seg label.all:has(input:checked) {
    background-color: var(--del-bg);
    color: var(--error);
  }
  .seg label:has(:focus-visible),
  .tree:has(:focus-visible) {
    outline: 2px solid var(--accent);
  }
  .tree.icon-only {
    justify-content: center;
    width: 28px;
    min-height: 28px;
    padding: 0;
    flex: none;
  }
  .tree.on {
    color: var(--accent);
    background: var(--raise);
  }
  .tree:has(input:disabled) {
    background: none;
    opacity: 0.45;
    cursor: default;
  }
  .under {
    justify-content: center;
  }
  /* With little room the labels give way to their icons. */
  @container (max-width: 620px) {
    .controls :global(.chip span),
    .controls :global(.chip svg ~ svg) {
      display: none;
    }
  }
  .send {
    width: 34px;
    height: 34px;
    flex: none;
    padding: 0;
    border-radius: 50%;
  }
  p {
    font-size: 12px;
  }
  .danger {
    color: var(--error);
  }
</style>
