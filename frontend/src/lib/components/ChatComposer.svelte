<script lang="ts">
  import { tick } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import { app, attempt } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText, providerEntries } from '../view.ts';
  import AgentUsage from './AgentUsage.svelte';
  import Attachments from './Attachments.svelte';
  import BranchPicker from './BranchPicker.svelte';
  import BrowserButton from './BrowserButton.svelte';
  import CommandMenu from './CommandMenu.svelte';
  import ContextMeter from './ContextMeter.svelte';
  import FolderButton from './FolderButton.svelte';
  import Icon from './Icon.svelte';
  import IsolateButton from './IsolateButton.svelte';
  import ModelPicker from './ModelPicker.svelte';
  import Picker from './Picker.svelte';
  import PrepButton from './PrepButton.svelte';
  import QuestionButton from './QuestionButton.svelte';

  let {
    session,
    busy,
    sending,
    opening,
    sentCount,
    queue,
    questionOn = $bindable(false),
    onwake,
    onsend,
    onstop,
    onswitch,
    onfail,
  }: {
    session: Session;
    busy: boolean;
    sending: boolean;
    opening: boolean;
    sentCount: number;
    queue: string[];
    questionOn?: boolean;
    onwake: () => void;
    onsend: () => void;
    onstop: () => void;
    onswitch: (agentId: string) => void;
    onfail: (message: string) => void;
  } = $props();

  let field = $state<HTMLTextAreaElement>();
  let menu = $state<ReturnType<typeof CommandMenu>>();
  let attachments = $state<ReturnType<typeof Attachments>>();

  let editingQueue = $state(-1);
  let editingQueueText = $state('');
  let queueInput = $state<HTMLInputElement>();

  const provider = $derived(session.agentId as keyof typeof texts.providers);
  const stops = $derived(busy && !app.drafts[session.id]?.trim());

  async function startEditQueue(index: number, text: string) {
    editingQueue = index;
    editingQueueText = text;
    await tick();
    queueInput?.select();
  }

  function saveEditQueue(index: number, oldText: string) {
    if (editingQueue !== index) return;
    const next = editingQueueText.trim();
    editingQueue = -1;
    if (!next || next === oldText) return;
    void attempt(() => Sessions.EditQueue(session.id, index, oldText, next));
  }

  function onkeydown(event: KeyboardEvent) {
    if (menu?.key(event)) return;
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      onsend();
    }
  }
</script>

<div
  data-luna="composer"
  class="composer"
  id={`attach-${session.id}`}
  data-file-drop-target
  data-drop={texts.dropToAttach}
>
  <CommandMenu
    bind:this={menu}
    agentId={session.agentId}
    sessionId={session.id}
    {field}
    bind:text={app.drafts[session.id]}
  />
  {#if queue.length}
    <ul class="queue" aria-label={texts.queueLabel}>
      {#each queue as text, i (i)}
        <li>
          <small class="muted">{texts.queued}</small>
          {#if editingQueue === i}
            <input
              class="queue-edit"
              bind:this={queueInput}
              bind:value={editingQueueText}
              aria-label={texts.editQueue}
              onblur={() => saveEditQueue(i, text)}
              onkeydown={(event) => {
                if (event.key === 'Enter') saveEditQueue(i, text);
                if (event.key === 'Escape') editingQueue = -1;
              }}
            />
          {:else}
            <span title={text}>{text}</span>
            {#if i > 0}
              <button
                class="quiet icon"
                aria-label={texts.promoteQueue}
                title={texts.promoteQueue}
                onclick={() => attempt(() => Sessions.PromoteQueue(session.id, i, text))}
              >
                <Icon name="up" />
              </button>
            {/if}
            <button
              class="quiet icon"
              aria-label={texts.editQueue}
              title={texts.editQueue}
              onclick={() => startEditQueue(i, text)}
            >
              <Icon name="pencil" />
            </button>
          {/if}
          <button
            class="quiet icon"
            aria-label={texts.unqueue}
            title={texts.unqueue}
            onclick={() => {
              editingQueue = -1;
              void attempt(() => Sessions.Unqueue(session.id, i, text));
            }}
          >
            <Icon name="close" />
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  <Attachments bind:this={attachments} draft={session.id} {field} />
  <textarea
    bind:this={field}
    onpaste={(event) => attachments?.paste(event)}
    oninput={onwake}
    rows="2"
    aria-label={texts.message}
    placeholder={texts.message}
    bind:value={app.drafts[session.id]}
    {onkeydown}
  ></textarea>
  <div class="controls">
    <button
      class="quiet icon"
      aria-label={texts.attach}
      title={texts.attach}
      onclick={() => attachments?.pick()}
    >
      <Icon name="clip" />
    </button>
    <Picker
      label={texts.agent}
      value={session.agentId}
      shown={texts.providers[provider]}
      entries={providerEntries(app.preferences)}
      onpick={onswitch}
      onsetup={() => (app.settingsOpen = true)}
    />
    <ModelPicker
      agentId={session.agentId}
      sessionId={session.id}
      status={session.status}
      {onfail}
    />
    <BrowserButton
      {session}
      {opening}
      sent={sentCount}
      onfail={(error) => onfail(errorText(error))}
    />
    <ContextMeter sessionId={session.id} />
    <button
      class="primary send"
      aria-label={stops ? texts.stop : texts.send}
      title={stops ? texts.stop : texts.send}
      disabled={sending}
      onclick={() => (stops ? onstop() : onsend())}
    >
      <Icon name={stops ? 'stop' : 'up'} />
    </button>
  </div>
</div>
<div class="under below">
  <FolderButton
    name={app.projects.find((p) => p.id === session.projectId)?.name ?? texts.noProject}
  />
  <IsolateButton {session} {busy} onfail={(error) => onfail(errorText(error))} />
  {#if session.projectId}
    <BranchPicker
      projectId={session.projectId}
      sessionId={session.id}
      onfail={(error) => onfail(errorText(error))}
    />
  {/if}
  <QuestionButton {session} bind:on={questionOn} onfail={(error) => onfail(errorText(error))} />
  {#if session.allowAll}
    <span class="allow-all" title={texts.allowAll} aria-label={texts.allowAll} role="img">
      <Icon name="zap" />
    </span>
  {/if}
  {#if session.agentId === 'luna-native'}<AgentUsage sessionId={session.id} />{/if}
  {#if session.branch}<PrepButton projectId={session.projectId} />{/if}
</div>

<style>
  .composer {
    position: relative;
    flex: none;
    width: calc(100% - 40px);
    max-width: 700px;
    margin: 0 auto 6px;
    padding: 8px 10px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 16px;
    box-shadow: 0 8px 24px -18px rgba(0, 0, 0, 0.55);
    container-type: inline-size;
    transition:
      border-color var(--motion-fast),
      box-shadow var(--motion-fast);
  }
  .composer:focus-within {
    border-color: color-mix(in srgb, var(--accent) 65%, var(--line));
    box-shadow:
      0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent),
      0 10px 26px -18px rgba(0, 0, 0, 0.6);
  }
  .below {
    width: calc(100% - 40px);
    max-width: 700px;
    margin: 0 auto 10px;
  }
  .allow-all {
    display: inline-flex;
    align-items: center;
    color: var(--error);
  }
  textarea {
    display: block;
    width: 100%;
    max-height: 200px;
    resize: none;
    font: inherit;
    color: inherit;
    background: none;
    border: 0;
    outline: 0;
    padding: 6px 6px 8px;
  }
  .controls {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .queue {
    display: grid;
    gap: 4px;
    max-height: 132px;
    margin-bottom: 6px;
    padding: 0;
    overflow: auto;
    list-style: none;
  }
  .queue li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 3px 5px 3px 12px;
    background: var(--raise);
    border-radius: 10px;
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .queue span {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .queue-edit {
    flex: 1;
    min-width: 0;
    padding: 3px 6px;
    border: 0;
    border-radius: 6px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    outline: none;
  }
  @container (max-width: 460px) {
    .controls {
      flex-wrap: wrap;
    }
  }
  .controls > :global(button.icon) {
    flex: none;
  }
  .send {
    flex: none;
    width: 34px;
    height: 34px;
    margin-left: auto;
    padding: 0;
    border-radius: 50%;
  }
</style>
