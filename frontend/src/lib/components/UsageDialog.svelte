<script lang="ts">
  import { onMount } from 'svelte';
  import { Usage } from '../../../bindings/luna/internal/app';
  import { app } from '../state.svelte.ts';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';
  import Icon from './Icon.svelte';
  import UsageCard from './UsageCard.svelte';

  let dialog: HTMLDialogElement;
  let programs = $state<string[] | null>(null);
  let failure = $state('');
  let asked = $state(0); // each refresh asks every CLI again

  async function refresh() {
    failure = '';
    try {
      programs = (await Usage.Programs()) ?? [];
      asked++;
    } catch (error) {
      failure = errorText(error);
    }
  }

  onMount(() => {
    dialog.showModal();
    void refresh();
  });
</script>

<dialog class="usage" bind:this={dialog} onclose={() => (app.usageOpen = false)}>
  <header>
    <h2>{texts.usageTitle}</h2>
    <button
      class="quiet icon"
      title={texts.usageRefresh}
      aria-label={texts.usageRefresh}
      onclick={refresh}
    >
      <Icon name="refresh" />
    </button>
  </header>
  {#key asked}
    {#each programs ?? [] as program (program)}
      <UsageCard {program} />
    {/each}
  {/key}
  {#if programs && !programs.length}<p class="detail">{texts.usageNone}</p>{/if}
  {#if failure}<p class="detail" role="alert">{failure}</p>{/if}
  <div class="actions">
    <button class="primary" onclick={() => dialog.close()}>{texts.close}</button>
  </div>
</dialog>

<style>
  .usage {
    width: 420px;
    max-height: 90vh;
    overflow: auto;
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
