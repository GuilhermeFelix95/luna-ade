<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { FitAddon } from '@xterm/addon-fit';
  import { Terminal } from '@xterm/xterm';
  import '@xterm/xterm/css/xterm.css';
  import { onMount, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import { app, attempt } from '../state.svelte.ts';
  import PrepCard from './PrepCard.svelte';
  import { openLinks } from '../links.ts';
  import { texts } from '../texts.ts';
  import { decodeBase64, errorText, isTerminal, joiner } from '../view.ts';

  // The parent recreates this component for each session.
  // Of several panes, only the focused one takes the keyboard.
  let { session, focused = true }: { session: Session; focused?: boolean } = $props();

  let element: HTMLDivElement;
  let opening = $state(false);
  let failure = $state('');
  let restart = $state(() => {});

  // In a conversation session this is a shell, apart from the agent's status.
  const shell = $derived(!isTerminal(session.agentId));
  const code = $derived((shell ? app.shellCodes : app.exitCodes)[session.id]);
  const over = $derived(
    shell ? code !== undefined : session.status === 'exited' || session.status === 'error',
  );

  onMount(() => {
    const id = untrack(() => session.id);
    const term = new Terminal({
      fontFamily: 'ui-monospace, "JetBrains Mono", "DejaVu Sans Mono", monospace',
      fontSize: 13,
      // The terminal keeps a dark background in both themes (specs/ui.md).
      theme: { background: '#14151e', foreground: '#dfe0ee' },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(element);
    openLinks(term);
    fit.fit();

    const join = joiner((data) => {
      opening = false;
      term.write(decodeBase64(data));
    });
    const off = Events.On('terminal.output', ({ data }) => {
      if (data.sessionId === id) join.push(data);
    });
    // Input to a process that ended is rejected; there is nothing to do.
    term.onData((data) => void Sessions.Write(id, data).catch(() => {}));
    term.onResize(({ cols, rows }) => void Sessions.Resize(id, cols, rows).catch(() => {}));
    // The first fit is at once; later ones wait for the size to settle, as the
    // side bars move.
    let settle: ReturnType<typeof setTimeout> | undefined;
    let fitted = false;
    const observer = new ResizeObserver(() => {
      clearTimeout(settle);
      if (fitted) settle = setTimeout(() => fit.fit(), 80);
      else fit.fit();
      fitted = true;
    });
    observer.observe(element);

    let alive = true;
    const start = async () => {
      opening = true;
      failure = '';
      term.reset();
      delete (shell ? app.shellCodes : app.exitCodes)[id];
      try {
        await Sessions.Start(id, term.cols, term.rows);
        if (!alive) return;
        if (untrack(() => focused)) term.focus();
      } catch (error) {
        if (!alive) return;
        failure = errorText(error);
      }
      opening = false;
    };
    restart = start;

    void (async () => {
      const snap = await Sessions.Attach(id);
      if (!alive) return;
      join.snapshot(snap);
      if (snap.exitCode !== null) (shell ? app.shellCodes : app.exitCodes)[id] = snap.exitCode;
      // A CLI session that was just created, or a shell never opened.
      const fresh = shell ? !snap.seq && snap.exitCode === null : session.status === 'starting';
      if (fresh && !session.archivedAt) await start();
      else void Sessions.Resize(id, term.cols, term.rows).catch(() => {});
      if (!alive) return;
      if (untrack(() => focused)) term.focus();
    })();

    return () => {
      alive = false;
      observer.disconnect();
      clearTimeout(settle);
      off();
      term.dispose();
    };
  });
</script>

<div class="terminal">
  {#if !shell}
    <div class="prepare">
      <PrepCard
        {session}
        onretry={() => restart?.()}
        onskip={() => restart?.()}
        onstop={() => attempt(() => Sessions.StopPrep(session.id))}
      />
    </div>
  {/if}
  <div class="screen" bind:this={element}></div>
  {#if opening}
    <div class="notice" role="status">{texts.opening}</div>
  {:else if failure || over}
    <div class="notice" role="status">
      <span class={{ error: failure }}>
        {failure || (code === undefined ? texts.ended : texts.exited(code))}
      </span>
      {#if !session.archivedAt}
        <button class="primary" onclick={restart}>{texts.restart}</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .terminal {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    margin: 10px 8px 8px;
    overflow: hidden;
    border-radius: 10px;
    background: var(--term);
  }
  .prepare:not(:empty) {
    max-height: 70%;
    margin: 8px 14px;
    overflow: auto;
    color: var(--text);
  }
  .screen {
    flex: 1;
    min-height: 0;
    margin: 8px 14px;
  }
  .notice {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 8px 14px;
    background: var(--raise);
    border-top: 1px solid var(--line);
  }
  .error {
    color: var(--error);
  }
</style>
