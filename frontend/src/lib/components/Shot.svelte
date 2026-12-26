<script lang="ts">
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';

  import { openVisual } from '../visuals.svelte.ts';
  function open() {
    if (look === 'fold') openVisual(name.split('/')[0], undefined, name);
    else full = true;
  }
  // inline: in the text of a message. thumb: in the message box.
  let { name, look = 'fold' }: { name: string; look?: 'fold' | 'inline' | 'thumb' } = $props();

  let full = $state(false);
  let dialog = $state<HTMLDialogElement>();
  $effect(() => {
    if (full) dialog?.showModal();
  });
</script>

{#snippet shot()}
  <button
    class={['shot', look]}
    aria-label={look === 'fold' ? 'Abrir no Visuals' : texts.enlargeImage}
    onclick={open}
  >
    <img src={`/session-images/${name}`} alt={texts.agentImage} />
  </button>
{/snippet}

{#if look === 'fold'}
  <details open>
    <summary>{texts.image}</summary>
    {@render shot()}
  </details>
{:else}
  {@render shot()}
{/if}

{#if full}
  <!-- Escape closes it natively; any click does too. -->
  <dialog bind:this={dialog} aria-label={texts.enlargeImage} onclose={() => (full = false)}>
    <button class="all" aria-label={texts.close} onclick={() => (full = false)}>
      <img src={`/session-images/${name}`} alt={texts.agentImage} />
      <span><Icon name="close" /></span>
    </button>
  </dialog>
{/if}

<style>
  details {
    justify-self: start;
    width: min(240px, 100%);
  }
  summary {
    margin-bottom: 6px;
    color: var(--muted);
    cursor: pointer;
  }
  .shot {
    display: block;
    width: 100%;
    height: auto;
    padding: 0;
    background: none;
    cursor: zoom-in;
  }
  .shot img {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 12px;
    box-shadow: 0 0 0 1px var(--line);
  }
  .fold img {
    max-height: 200px;
    object-fit: contain;
  }
  .inline {
    /* Not a percentage: the bubble takes its width from what it holds. */
    width: 220px;
    max-width: 100%;
    margin: 6px 0;
  }
  .thumb {
    width: 76px;
    height: 46px;
  }
  .thumb img {
    height: 46px;
    object-fit: cover;
    border-radius: 9px;
  }
  dialog {
    width: 100vw;
    max-width: none;
    height: 100vh;
    max-height: none;
    margin: 0;
    padding: 0;
    background: #000e;
    border-radius: 0;
  }
  .all {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    padding: 24px;
    background: none;
    border-radius: 0;
    cursor: zoom-out;
  }
  .all img {
    width: 100%;
    height: 100%;
    min-height: 0;
    object-fit: contain;
  }
  .all span {
    position: fixed;
    top: 16px;
    right: 16px;
    color: #fff;
  }
</style>
