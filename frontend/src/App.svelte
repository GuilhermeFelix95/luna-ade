<script lang="ts">
  import { onMount } from 'svelte';
  import { Terminal, Window } from '../bindings/luna/internal/app';
  import TerminalView from './lib/components/TerminalView.svelte';
  import TrustDialog from './lib/components/TrustDialog.svelte';
  import { texts } from './lib/texts.ts';

  let asking = $state('');
  let folder = $state('');

  onMount(() => requestAnimationFrame(() => void Window.Ready()));

  async function pick() {
    const path = await Terminal.PickFolder();
    if (!path) return;
    // The backend already stopped the previous run.
    folder = '';
    asking = path;
  }

  async function answer(trusted: boolean) {
    const path = asking;
    asking = '';
    if (!trusted) return;
    await Terminal.Trust();
    folder = path;
  }
</script>

<header>
  <h1>Luna</h1>
  <span class="path">{folder}</span>
  {#if folder}<button onclick={pick}>{texts.change}</button>{/if}
</header>
<main>
  {#if folder}
    <TerminalView />
  {:else}
    <div class="empty">
      <p>{texts.empty}</p>
      <button class="primary" onclick={pick}>{texts.pick}</button>
    </div>
  {/if}
</main>
{#if asking}
  <TrustDialog path={asking} onanswer={answer} />
{/if}

<style>
  header {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 56px;
    padding: 0 14px;
    border-bottom: 1px solid var(--line);
  }
  h1 {
    font-size: 16px;
  }
  .path {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--muted);
  }
  main {
    height: calc(100% - 56px);
  }
  .empty {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
  }
</style>
