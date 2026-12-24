<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { onMount, tick, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Item, Session } from '../../../bindings/luna/internal/core';
  import { app, attempt } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText, mergeItem } from '../view.ts';
  import Approval from './Approval.svelte';

  // The parent recreates this component for each session.
  let { session, onterminal }: { session: Session; onterminal: () => void } = $props();

  let items = $state.raw<Item[]>([]);
  let thread: HTMLDivElement;
  let failure = $state('');
  let sending = $state(false);

  const preferences = $derived(app.preferences);
  // Why the agent cannot be used yet, if it cannot.
  const blocked = $derived.by(() => {
    if (!preferences) return '';
    switch (session.agentId) {
      case 'codex-acp':
        if (!preferences.codex.path) return texts.errors.codex_not_found;
        return preferences.codexAdapter.path ? '' : texts.errors.codex_adapter_not_found;
      case 'opencode-acp':
        return preferences.openCode.path ? '' : texts.errors.opencode_not_found;
    }
    if (!preferences.claude.path) return texts.errors.agent_not_found;
    if (!preferences.adapter.path) return texts.errors.adapter_not_found;
    return preferences.hasKey ? '' : texts.needKey;
  });
  const busy = $derived(['starting', 'running', 'waiting_approval'].includes(session.status));

  async function add(item: Item) {
    // Follow the answer only if the user has not scrolled up to read.
    const atEnd = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 40;
    items = mergeItem(items, item);
    if (atEnd) {
      await tick();
      thread.scrollTop = thread.scrollHeight;
    }
  }

  onMount(() => {
    const id = untrack(() => session.id);
    const off = Events.On('session.item', ({ data }) => {
      if (data.sessionId === id) void add(data.item);
    });
    void attempt(async () => {
      for (const item of (await Sessions.History(id)) ?? []) await add(item);
    });
    return off;
  });

  async function send() {
    const text = app.drafts[session.id]?.trim();
    if (!text || busy || sending) return;
    sending = true;
    failure = '';
    try {
      await Sessions.Prompt(session.id, text);
      app.drafts[session.id] = '';
    } catch (error) {
      failure = errorText(error);
    }
    sending = false;
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void send();
    }
  }
</script>

<div class="thread" bind:this={thread}>
  {#each items as item (item.seq)}
    <div class="item">
      {#if item.type === 'user'}
        <p class="user">{item.text}</p>
      {:else if item.type === 'message'}
        <p class="text">{item.text}</p>
      {:else if item.type === 'thought'}
        <details>
          <summary>{texts.thought}</summary>
          <p class="text muted">{item.text}</p>
        </details>
      {:else if item.type === 'tool'}
        <p class={['tool', item.status]}>{item.title}</p>
      {:else if item.type === 'plan'}
        <ul>
          {#each item.entries ?? [] as entry, i (i)}
            <li class={entry.status}>{entry.content}</li>
          {/each}
        </ul>
      {:else if item.type === 'approval'}
        <Approval
          {item}
          onanswer={(option) =>
            attempt(() => Sessions.Respond(session.id, item.requestId ?? '', option))
          }
        />
      {:else}
        <p class="text failure">{item.text}</p>
      {/if}
    </div>
  {/each}
  {#if session.status === 'starting'}
    <p class="center muted" role="status">{texts.startingAgent}</p>
  {:else if !items.length && !blocked}
    <p class="center muted">{texts.describeTask}</p>
  {/if}
  {#if blocked}
    <div class="center">
      <p>{blocked}</p>
      <div class="buttons">
        <button class="primary" onclick={() => (app.settingsOpen = true)}>
          {blocked === texts.needKey ? texts.addKey : texts.openSettings}
        </button>
        <button onclick={onterminal}>{texts.goTerminal}</button>
      </div>
    </div>
  {/if}
</div>

{#if failure}<p class="failure bar" role="alert">{failure}</p>{/if}
{#if !blocked && !session.archivedAt}
  <div class="composer">
    <textarea
      rows="2"
      aria-label={texts.message}
      placeholder={texts.message}
      bind:value={app.drafts[session.id]}
      {onkeydown}
    ></textarea>
    <button class="primary" disabled={busy || sending} onclick={send}>{texts.send}</button>
  </div>
{/if}

<style>
  .thread {
    display: flex;
    flex-direction: column;
    gap: 10px;
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 14px;
  }
  /* Skips layout and paint of what is off screen in long conversations. */
  .item {
    flex: none;
    content-visibility: auto;
    contain-intrinsic-height: auto 40px;
  }
  .text,
  .user {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    user-select: text;
  }
  .user {
    width: fit-content;
    max-width: 80%;
    margin-left: auto;
    padding: 8px 12px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  .tool {
    padding-left: 10px;
    border-left: 2px solid var(--line);
    overflow-wrap: anywhere;
    font-weight: 600;
  }
  .tool.failed,
  .failure {
    color: var(--error);
  }
  .tool.pending,
  .tool.in_progress {
    border-color: var(--accent);
  }
  ul {
    list-style: '○ ' inside;
  }
  li.completed {
    list-style-type: '● ';
  }
  .center {
    margin: auto;
    text-align: center;
  }
  .buttons {
    display: flex;
    justify-content: center;
    gap: 6px;
    margin-top: 12px;
  }
  .bar {
    padding: 6px 14px;
  }
  .composer {
    display: flex;
    height: var(--bottom);
    align-items: stretch;
    gap: 8px;
    flex: none;
    padding: 10px 14px;
    border-top: 1px solid var(--line);
  }
  .composer button {
    align-self: flex-end;
  }
  textarea {
    flex: 1;
    resize: none;
    font: inherit;
    color: inherit;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 8px 10px;
  }
</style>
