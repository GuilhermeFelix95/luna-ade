<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { onMount } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { WorktreeEntry } from '../../../bindings/luna/internal/services';
  import { show } from '../grid.svelte.ts';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';

  let { projectId, sessionId = '' }: { projectId: string; sessionId?: string } = $props();

  let list = $state<WorktreeEntry[]>([]);
  let loading = $state(false);
  let failure = $state('');
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;

  export async function refresh(silent = false) {
    if (!projectId && !sessionId) {
      list = [];
      return;
    }
    if (!silent) {
      loading = true;
      failure = '';
    }
    try {
      list = await Sessions.Worktrees(projectId, sessionId);
      if (silent) failure = '';
    } catch (error) {
      if (!silent || list.length === 0) {
        failure = error instanceof Error ? error.message : errorText(error);
      }
    } finally {
      if (!silent) loading = false;
    }
  }

  function scheduleRefresh() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => void refresh(true), 400);
  }

  function affectsProject(sid: string) {
    if (!sid) return false;
    if (sid === sessionId) return true;
    return !!projectId && app.sessions.some((s) => s.id === sid && s.projectId === projectId);
  }

  onMount(() => {
    void refresh();
    const offStatus = Events.On('session.status', ({ data }) => {
      if (affectsProject(data.sessionId)) scheduleRefresh();
    });
    const offWatch = Events.On('worktree.changed', ({ data }) => {
      if (affectsProject(data.sessionId)) scheduleRefresh();
    });
    const onFocus = () => scheduleRefresh();
    window.addEventListener('focus', onFocus);
    const poll = setInterval(() => {
      if (document.hasFocus()) void refresh(true);
    }, 15000);
    return () => {
      clearTimeout(debounceTimer);
      clearInterval(poll);
      window.removeEventListener('focus', onFocus);
      offStatus();
      offWatch();
    };
  });

  const labelOf = (wt: WorktreeEntry) =>
    wt.branch || (wt.detached ? `${texts.detachedHead} ${wt.head.slice(0, 7)}` : wt.path);

  const statusLabel = (wt: WorktreeEntry) => {
    if (wt.active) return texts.worktreeActive;
    if (wt.current) return texts.worktreeCurrent;
    return texts.worktreeInactive;
  };
</script>

<div class="worktrees">
  {#if loading && list.length === 0}
    <p class="note">{texts.loadingWorktrees}</p>
  {:else if failure}
    <p class="failure" role="alert">{failure}</p>
  {:else if list.length === 0}
    <p class="note">{texts.noWorktrees}</p>
  {:else}
    <ul>
      {#each list as wt (wt.path)}
        <li class={{ active: wt.active, current: wt.current }}>
          <div class="row">
            <span class="dot" aria-hidden="true"></span>
            <strong title={wt.path}>{labelOf(wt)}</strong>
            <span class="badge">{statusLabel(wt)}</span>
          </div>
          {#if wt.sessionTitle}
            <button
              class="session-link"
              onclick={() => {
                if (wt.sessionId) show(wt.sessionId);
              }}
            >
              {wt.sessionTitle}
              {#if wt.sessionStatus}
                · {texts.status[wt.sessionStatus as keyof typeof texts.status] ?? wt.sessionStatus}
              {/if}
            </button>
          {/if}
          <small title={wt.path}>{wt.path}</small>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .worktrees {
    padding: 8px 12px 16px;
    overflow: auto;
  }
  .note {
    color: var(--muted);
    font-size: 13px;
  }
  .failure {
    color: var(--error);
    font-size: 13px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  li {
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--raise);
    display: grid;
    gap: 4px;
  }
  li.active {
    border-color: var(--accent);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    flex: none;
    background: var(--muted);
  }
  li.active .dot {
    background: none;
    border: 1.5px solid color-mix(in srgb, var(--accent) 22%, transparent);
    border-top-color: var(--accent);
    border-right-color: var(--accent);
    animation: wt-spin 0.9s linear infinite;
  }
  li.current:not(.active) .dot {
    background: var(--accent);
  }
  @keyframes wt-spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    li.active .dot {
      animation: none;
    }
  }
  strong {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 500;
  }
  .badge {
    font-size: 11px;
    color: var(--muted);
    white-space: nowrap;
  }
  li.active .badge {
    color: var(--add);
  }
  .session-link {
    justify-self: start;
    padding: 0;
    background: none;
    border: none;
    color: var(--accent);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
    text-align: left;
  }
  small {
    color: var(--muted);
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
