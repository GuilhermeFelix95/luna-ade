<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { loadUsage, usage } from '../usage.svelte.ts';
  import { errorText } from '../view.ts';
  import Icon from './Icon.svelte';
  import UsageCard from './UsageCard.svelte';

  let dialog: HTMLDialogElement;

  // Shown only with something to show: it never assembles in front of the user.
  $effect(() => {
    if (usage.programs && !dialog.open) dialog.showModal();
  });
  onMount(() => void loadUsage());
</script>

<dialog class="usage" bind:this={dialog} onclose={() => (app.usageOpen = false)}>
  <header>
    <h2>{texts.usageTitle}</h2>
    <button
      class="quiet icon"
      title={texts.usageRefresh}
      aria-label={texts.usageRefresh}
      disabled={usage.loading}
      onclick={loadUsage}
    >
      <Icon name="refresh" />
    </button>
  </header>
  <div class="grid">
    {#each usage.programs ?? [] as program (program)}
      <UsageCard {program} report={usage.reports[program]} />
    {/each}
  </div>
  {#if usage.programs && !usage.programs.length && !usage.error}
    <p class="detail">{texts.usageNone}</p>
  {/if}
  {#if usage.error}<p class="detail" role="alert">{errorText(usage.error)}</p>{/if}
  <div class="actions">
    <button class="primary" onclick={() => dialog.close()}>{texts.close}</button>
  </div>
</dialog>

<style>
  .usage {
    width: 760px;
    max-width: 92vw;
    max-height: 90vh;
    overflow: auto;
  }
  .usage::backdrop {
    backdrop-filter: none;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin-top: 8px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  header h2 {
    margin: 0;
  }
</style>
