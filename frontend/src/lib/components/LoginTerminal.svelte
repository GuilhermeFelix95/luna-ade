<script lang="ts">
  import { Events } from '@wailsio/runtime';
  import { FitAddon } from '@xterm/addon-fit';
  import { Terminal } from '@xterm/xterm';
  import '@xterm/xterm/css/xterm.css';
  import { onMount, untrack } from 'svelte';
  import { Settings } from '../../../bindings/luna/internal/app';
  import { openLinks } from '../links.ts';
  import { texts } from '../texts.ts';
  import { decodeBase64, errorText } from '../view.ts';

  let {
    program,
    mode = 'login',
    onexit,
  }: { program: string; mode?: 'login' | 'install'; onexit: () => void } = $props();

  let element: HTMLDivElement;
  let message = $state('');

  onMount(() => {
    const term = new Terminal({
      fontFamily: 'ui-monospace, "JetBrains Mono", "DejaVu Sans Mono", monospace',
      fontSize: 12,
      rows: 12,
      theme: { background: '#0f1420', foreground: '#d7deec' },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(element);
    openLinks(term);
    fit.fit();

    const offOutput = Events.On('login.output', ({ data }) => term.write(decodeBase64(data.data)));
    const offExit = Events.On('login.exit', ({ data }) => {
      message = texts.exited(data.exitCode);
      onexit();
    });
    // Input to a command that ended is rejected; there is nothing to do.
    term.onData((data) => void Settings.WriteLogin(data).catch(() => {}));
    const target = untrack(() => program);
    const start =
      untrack(() => mode) === 'install'
        ? Settings.StartInstall(target, term.cols, term.rows)
        : Settings.StartLogin(target, term.cols, term.rows);
    void start.then(() => term.focus()).catch((error) => (message = errorText(error)));

    return () => {
      offOutput();
      offExit();
      term.dispose();
      void Settings.StopLogin();
    };
  });
</script>

<div class="screen" bind:this={element}></div>
{#if message}<p class="detail" role="status">{message}</p>{/if}

<style>
  .screen {
    grid-column: 1 / -1;
    margin-top: 6px;
    padding: 6px 8px;
    background: #0f1420;
    border-radius: 6px;
    overflow: hidden;
  }
  p {
    grid-column: 1 / -1;
  }
</style>
