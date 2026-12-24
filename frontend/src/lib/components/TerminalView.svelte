<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { FitAddon } from '@xterm/addon-fit';
  import { Terminal } from '@xterm/xterm';
  import '@xterm/xterm/css/xterm.css';
  import { onMount, untrack } from 'svelte';
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { Session } from '../../../bindings/luna/internal/core';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { decodeBase64, errorText, joiner } from '../view.ts';

  // The parent recreates this component for each session.
  let { session }: { session: Session } = $props();

  let element: HTMLDivElement;
  let opening = $state(false);
  let failure = $state('');
  let restart = $state(() => {});

  const over = $derived(session.status === 'exited' || session.status === 'error');
  const code = $derived(app.exitCodes[session.id]);

  onMount(() => {
    const id = untrack(() => session.id);
    const term = new Terminal({
      fontFamily: 'ui-monospace, "JetBrains Mono", "DejaVu Sans Mono", monospace',
      fontSize: 13,
      // The terminal keeps a dark background in both themes (specs/ui.md).
      theme: { background: '#0f1420', foreground: '#d7deec' },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(element);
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
    const observer = new ResizeObserver(() => fit.fit());
    observer.observe(element);

    const start = async () => {
      opening = true;
      failure = '';
      term.reset();
      delete app.exitCodes[id];
      try {
        await Sessions.Start(id, term.cols, term.rows);
        term.focus();
      } catch (error) {
        failure = errorText(error);
      }
      opening = false;
    };
    restart = start;

    void (async () => {
      const snap = await Sessions.Attach(id);
      join.snapshot(snap);
      if (snap.exitCode !== null) app.exitCodes[id] = snap.exitCode;
      // A session that was just created has never run.
      if (session.status === 'starting') await start();
      else void Sessions.Resize(id, term.cols, term.rows).catch(() => {});
      term.focus();
    })();

    return () => {
      observer.disconnect();
      off();
      term.dispose();
    };
  });
</script>

<div class="terminal">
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
    background: #0f1420;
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
    background: var(--panel);
    border-top: 1px solid var(--line);
  }
  .error {
    color: var(--error);
  }
</style>
