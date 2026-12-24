<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { FitAddon } from '@xterm/addon-fit';
  import { Terminal } from '@xterm/xterm';
  import '@xterm/xterm/css/xterm.css';
  import { onMount } from 'svelte';
  import { Terminal as Backend } from '../../../bindings/luna/internal/app';
  import { decodeBase64, startErrorText } from '../view.ts';
  import { texts } from '../texts.ts';

  let element: HTMLDivElement;
  let opening = $state(true);
  let exitCode = $state<number | null>(null);
  let failure = $state('');
  let restart = $state(() => {});

  onMount(() => {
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

    let runId = '';
    const start = async () => {
      runId = crypto.randomUUID();
      opening = true;
      exitCode = null;
      failure = '';
      term.reset();
      try {
        await Backend.Start(runId, term.cols, term.rows);
        term.focus();
      } catch (error) {
        failure = startErrorText(error);
      }
      opening = false;
    };
    restart = start;

    const offOutput = Events.On('terminal.output', ({ data }) => {
      if (data.runId !== runId) return;
      opening = false;
      term.write(decodeBase64(data.data));
    });
    const offExit = Events.On('terminal.exit', ({ data }) => {
      if (data.runId === runId) exitCode = data.code;
    });
    // Input after the process exits is rejected by the backend; nothing to do.
    term.onData((data) => void Backend.Write(data).catch(() => {}));
    term.onResize(({ cols, rows }) => void Backend.Resize(cols, rows).catch(() => {}));
    const observer = new ResizeObserver(() => fit.fit());
    observer.observe(element);
    void start();

    return () => {
      observer.disconnect();
      offOutput();
      offExit();
      term.dispose();
    };
  });
</script>

<div class="terminal">
  <div class="screen" bind:this={element}></div>
  {#if failure || exitCode !== null}
    <div class="notice" role="status">
      <span class={{ error: failure }}>{failure || texts.exited(exitCode!)}</span>
      <button class="primary" onclick={restart}>{failure ? texts.retry : texts.restart}</button>
    </div>
  {:else if opening}
    <div class="notice" role="status">{texts.opening}</div>
  {/if}
</div>

<style>
  .terminal {
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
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
