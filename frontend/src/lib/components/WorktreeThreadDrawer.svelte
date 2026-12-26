<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { tick } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Item, Session } from '../../../bindings/luna/internal/core';
  import { isStep } from '../activity.ts';
  import { sendMessage } from '../plugins/plugins.svelte.ts';
  import { mergeItem } from '../view.ts';

  let {
    thread,
    onclose,
  }: {
    thread: Session;
    onclose: () => void;
  } = $props();

  let items = $state.raw<Item[]>([]);
  let loading = $state(true);
  let draft = $state('');
  let sending = $state(false);
  let bodyEl: HTMLDivElement | undefined = $state();

  const shown = $derived(items.filter((i) => !isStep(i) && (i.text?.trim() || i.title?.trim())));
  const running = $derived(['starting', 'running', 'waiting_approval'].includes(thread.status));
  const isGenericBranch = $derived(thread.branch?.startsWith('luna/') ?? false);

  function scrollBottom() {
    void tick().then(() => {
      if (bodyEl) bodyEl.scrollTop = bodyEl.scrollHeight;
    });
  }

  $effect(() => {
    const id = thread.id;
    loading = true;
    items = [];
    let stale = false;
    void Sessions.HistoryPage(id, 0, 50)
      .then((res) => {
        if (stale) return;
        items = res.items ?? [];
        loading = false;
        scrollBottom();
      })
      .catch(() => {
        if (!stale) loading = false;
      });
    const off = Events.On('session:item', (ev: { data?: { sessionId?: string; item?: Item } }) => {
      const payload = ev?.data;
      if (!payload || payload.sessionId !== id || !payload.item) return;
      items = mergeItem(items, payload.item);
      scrollBottom();
    });
    return () => {
      stale = true;
      off?.();
    };
  });

  async function submit(e: Event) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    sending = true;
    draft = '';
    try {
      await sendMessage(thread.id, text, []);
      scrollBottom();
    } catch {
      draft = text;
    } finally {
      sending = false;
    }
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') onclose();
  }
</script>

<svelte:window onkeydown={onKeydown} />

<aside class="wt-drawer" aria-label={`Thread ${thread.title}`}>
  <header class="wt-head">
    <div class="wt-head-left">
      <span class={['wt-moon', running ? 'running' : 'done']}></span>
      <span class="wt-title">{thread.title}</span>
    </div>
    <button
      class="wt-close"
      type="button"
      onclick={onclose}
      title="Fechar (Esc)"
      aria-label="Fechar thread"
    >
      ×
    </button>
  </header>

  {#if thread.branch}
    <div class={['wt-branch', isGenericBranch ? 'generic' : 'renamed']}>
      {thread.branch}
    </div>
  {/if}

  <div class="wt-body" bind:this={bodyEl}>
    {#if loading}
      <p class="wt-empty">Carregando thread…</p>
    {:else if !shown.length}
      <p class="wt-empty">Nenhuma mensagem nesta thread ainda.</p>
    {:else}
      {#each shown as item (item.seq)}
        <div class={['wt-msg', item.type === 'user' ? 'user' : 'agent']}>
          {item.text || item.title}
        </div>
      {/each}
    {/if}
  </div>

  <form class="wt-form" onsubmit={submit}>
    <input
      type="text"
      bind:value={draft}
      placeholder="Responder na thread..."
      disabled={sending}
      autocomplete="off"
    />
    <button class="wt-send" type="submit" disabled={sending || !draft.trim()} aria-label="Enviar">
      ↑
    </button>
  </form>
</aside>

<style>
  .wt-drawer {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: min(400px, 46cqi);
    background: var(--surface);
    border-left: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    z-index: 25;
    box-shadow: var(--shadow);
  }
  .wt-head {
    height: 46px;
    padding: 0 12px 0 16px;
    border-bottom: 1px solid var(--line);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex: none;
  }
  .wt-head-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .wt-title {
    font-size: 13.5px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .wt-close {
    width: 28px;
    height: 28px;
    min-height: 28px;
    padding: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font-size: 16px;
  }
  .wt-close:hover {
    background: var(--raise);
    color: var(--text);
  }
  .wt-moon {
    width: 10px;
    height: 10px;
    border-radius: 999px;
    flex: none;
  }
  .wt-moon.done {
    background: var(--add);
  }
  .wt-moon.running {
    background: var(--moon);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--moon) 22%, transparent);
  }
  .wt-branch {
    padding: 7px 16px;
    border-bottom: 1px solid var(--line);
    font:
      500 11.5px ui-monospace,
      SFMono-Regular,
      Menlo,
      monospace;
    background: color-mix(in srgb, var(--canvas) 45%, transparent);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .wt-branch.generic {
    color: var(--moon);
  }
  .wt-branch.renamed {
    color: var(--add);
  }
  .wt-body {
    flex: 1;
    overflow-y: auto;
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .wt-empty {
    color: var(--muted);
    font-size: 13px;
    margin: auto 0;
    text-align: center;
  }
  .wt-msg {
    max-width: 90%;
    font-size: 13.5px;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .wt-msg.user {
    align-self: flex-end;
    background: var(--raise);
    padding: 8px 12px;
    border-radius: 12px;
  }
  .wt-msg.agent {
    align-self: flex-start;
    color: var(--text);
  }
  .wt-form {
    padding: 10px 12px;
    border-top: 1px solid var(--line);
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .wt-form input {
    flex: 1;
    min-width: 0;
    background: var(--raise);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 8px 11px;
    color: var(--text);
    font: 13.5px var(--font-family);
  }
  .wt-send {
    width: 32px;
    height: 32px;
    min-height: 32px;
    padding: 0;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 700;
  }
  .wt-send:disabled {
    opacity: 0.45;
    cursor: default;
  }
</style>
