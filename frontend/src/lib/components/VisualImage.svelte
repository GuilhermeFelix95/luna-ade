<script lang="ts">
  let { name, zoom = $bindable(1) }: { name: string; zoom: number } = $props();
  let dialog = $state<HTMLDialogElement>(),
    failed = $state(false);
  function wheel(node: HTMLElement) {
    function change(e: WheelEvent) {
      if (!e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      zoom = Math.max(0.2, Math.min(5, zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.04 : 0.002))));
    }
    node.addEventListener('wheel', change, { passive: false });
    return () => node.removeEventListener('wheel', change);
  }
</script>

{#snippet image(full: boolean)}
  <div class="viewport" {@attach wheel}>
    <button
      aria-label={full ? 'Voltar à lateral' : 'Ver imagem na janela'}
      onclick={() => {
        zoom = 1;
        if (full) dialog?.close();
        else dialog?.showModal();
      }}
      style:width={zoom * 100 + '%'}
      style:height={zoom * 100 + '%'}
    >
      <img src={'/session-images/' + name} alt="Imagem gerada" onerror={() => (failed = true)} />
    </button>
  </div>
{/snippet}
{#if failed}
  <p>Imagem indisponível.</p>
{:else}
  {@render image(false)}
  <dialog bind:this={dialog} aria-label="Imagem gerada" onclose={() => (zoom = 1)}>
    {@render image(true)}
  </dialog>
{/if}

<style>
  .viewport {
    width: 100%;
    height: 100%;
    overflow: auto;
    display: flex;
    align-items: safe center;
    justify-content: safe center;
  }
  button {
    flex: none;
    padding: 0;
    background: transparent;
    cursor: zoom-in;
  }
  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
  }
  dialog {
    position: fixed;
    inset: 0;
    margin: 0;
    padding: 0;
    width: 100vw;
    height: 100vh;
    max-width: none;
    max-height: none;
    border: none;
    background: var(--canvas);
  }
  dialog button {
    cursor: zoom-out;
  }
</style>
