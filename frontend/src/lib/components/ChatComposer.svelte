<script lang="ts">
  import { boards } from '../visuals.svelte.ts';
  import { tick } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import { createAutosize } from '../autosize.ts';
  import { app, attempt } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';
  import AgentPicker from './AgentPicker.svelte';
  import AgentUsage from './AgentUsage.svelte';
  import Attachments from './Attachments.svelte';
  import BranchPicker from './BranchPicker.svelte';
  import BrowserButton from './BrowserButton.svelte';
  import CommandMenu from './CommandMenu.svelte';
  import ContextMeter from './ContextMeter.svelte';
  import FolderButton from './FolderButton.svelte';
  import Icon from './Icon.svelte';
  import IsolateButton from './IsolateButton.svelte';
  import QuestionButton from './QuestionButton.svelte';
  import VoiceButton from './VoiceButton.svelte';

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

  const stops = $derived(busy && !app.drafts[session.id]?.trim());

  const MAX_COMPOSER_HEIGHT = 160;
  const resizeField = createAutosize(MAX_COMPOSER_HEIGHT, 44);
  let resizeFrame = 0;
  $effect(() => {
    if (CSS.supports('field-sizing', 'content')) return;
    const text = app.drafts[session.id] ?? '';
    const box = field;
    if (!box) return;
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      resizeField(box, text);
    });
    return () => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = 0;
    };
  });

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

  function insertTranscript(spoken: string) {
    const current = app.drafts[session.id] ?? '';
    const box = field;
    if (box && document.activeElement === box) {
      const start = box.selectionStart ?? current.length;
      const end = box.selectionEnd ?? current.length;
      const prefix = current.slice(0, start);
      const suffix = current.slice(end);
      const sepBefore = prefix && !/\s$/.test(prefix) ? ' ' : '';
      const sepAfter = suffix && !/^\s/.test(suffix) ? ' ' : '';
      const next = `${prefix}${sepBefore}${spoken}${sepAfter}${suffix}`;
      app.drafts[session.id] = next;
      const caret = prefix.length + sepBefore.length + spoken.length;
      void tick().then(() => {
        box.focus();
        box.setSelectionRange(caret, caret);
      });
    } else {
      const sep = current && !/\s$/.test(current) ? ' ' : '';
      app.drafts[session.id] = `${current}${sep}${spoken}`;
      void tick().then(() => field?.focus());
    }
    onwake();
  }
</script>

<div class="dockwrap">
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
              <button
                class="quiet icon send-now"
                aria-label={texts.sendNowQueue}
                title={texts.sendNowQueue}
                onclick={() => attempt(() => Sessions.SendNowQueue(session.id, i, text))}
              >
                <Icon name="send" />
              </button>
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
    {#if boards[session.id]?.selection}
      <button
        class="quiet"
        onclick={() => (boards[session.id].selection = undefined)}
        title="Remover referência"
      >
        {boards[session.id].selection} ×
      </button>
    {/if}
    <Attachments bind:this={attachments} draft={session.id} {field} />
    <div class="input-row">
      <textarea
        bind:this={field}
        onpaste={(event) => attachments?.paste(event)}
        oninput={() => onwake()}
        rows="2"
        aria-label={texts.message}
        placeholder={texts.message}
        bind:value={app.drafts[session.id]}
        {onkeydown}
      ></textarea>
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
      hint={app.projects.find((p) => p.id === session.projectId)?.name ?? ''}
      disabled={sending}
      ontranscript={insertTranscript}
      {onfail}
    />
    <AgentPicker
      agentId={session.agentId}
      sessionId={session.id}
      status={session.status}
      onprovider={onswitch}
      {onfail}
    />
    <FolderButton
      name={app.projects.find((p) => p.id === session.projectId)?.name ?? texts.noProject}
    />
    {#if !session.branch}
      <IsolateButton {session} {busy} onfail={(error) => onfail(errorText(error))} />
    {/if}
    {#if session.projectId}
      <span class={['branch', { isolated: session.branch }]}>
        <BranchPicker
          projectId={session.projectId}
          sessionId={session.id}
          onfail={(error) => onfail(errorText(error))}
        />
      </span>
    {/if}
    <QuestionButton {session} bind:on={questionOn} onfail={(error) => onfail(errorText(error))} />
    {#if session.allowAll}
      <span class="allow-all" title={texts.allowAll} aria-label={texts.allowAll} role="img">
        <Icon name="zap" />
      </span>
    {/if}
    <BrowserButton
      {session}
      {opening}
      sent={sentCount}
      onfail={(error) => onfail(errorText(error))}
    />
    <span class="grow"></span>
    {#if session.agentId === 'luna-native'}<AgentUsage sessionId={session.id} />{/if}
    <ContextMeter sessionId={session.id} />
  </div>
</div>

<style>
  /* The same column as the conversation above (Conversation.svelte). */
  .dockwrap {
    flex: none;
    contain: layout style;
    padding: 0 calc(var(--side) + var(--cards, 0px) + 8px) 18px var(--side);
  }
  .composer {
    position: relative;
    padding: 12px 12px 10px 14px;
    background: var(--raise);
    border-radius: 22px;
    box-shadow:
      0 0 0 1px var(--line),
      0 16px 40px -18px #000c;
    container-type: inline-size;
    transition: box-shadow var(--motion-fast);
  }
  .composer:focus-within {
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--accent) 65%, var(--line)),
      0 16px 40px -18px #000c;
  }
  .allow-all {
    display: inline-flex;
    flex: none;
    align-items: center;
    color: var(--error);
  }
  .branch {
    display: flex;
    min-width: 0;
  }
  .branch.isolated :global(.branch-btn) {
    color: var(--accent);
  }
  .grow {
    flex: 1;
  }
  .input-row {
    display: flex;
    align-items: flex-end;
    gap: 8px;
  }
  textarea {
    field-sizing: content;
    display: block;
    flex: 1;
    width: 100%;
    min-height: 44px;
    max-height: 160px;
    overflow-y: auto;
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
    gap: 6px;
    align-items: center;
    padding: 8px 6px 0;
    container-type: inline-size;
  }
  .controls > :global(button.icon) {
    width: 30px;
    height: 30px;
    border-radius: 9px;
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
    background: var(--surface);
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
  /* With little room the labels give way to their icons. */
  @container (max-width: 620px) {
    .controls :global(.chip span),
    .controls :global(.chip svg ~ svg) {
      display: none;
    }
  }
  .controls > :global(button.icon) {
    flex: none;
  }
  .send {
    flex: none;
    width: 34px;
    height: 34px;
    padding: 0;
    border-radius: 50%;
  }
</style>
