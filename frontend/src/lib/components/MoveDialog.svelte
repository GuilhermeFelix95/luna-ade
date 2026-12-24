<script lang="ts">
  import { under, parentOf } from '../files.ts';
  import { texts } from '../texts.ts';
  import Icon from './Icon.svelte';

  // The way to move an item without dragging it.
  let {
    path,
    root,
    folders,
    onanswer,
  }: {
    path: string;
    root: string; // the name of the session's folder
    folders: string[];
    onanswer: (to: string | null) => void;
  } = $props();

  const choices = $derived(
    ['', ...folders].filter((f) => f !== parentOf(path) && !(f && under(f, path))),
  );
  let picked = $state<string>();
  const chosen = $derived(picked ?? choices[0]);

  let dialog: HTMLDialogElement;
  $effect(() => dialog.showModal());

  const answer = () => onanswer(dialog.returnValue === 'ok' ? (chosen ?? null) : null);
</script>

<dialog bind:this={dialog} onclose={answer}>
  <form method="dialog">
    <h2>{texts.moveItemTitle(path.slice(path.lastIndexOf('/') + 1))}</h2>
    <div class="list">
      {#each choices as folder (folder)}
        <button type="button" aria-pressed={folder === chosen} onclick={() => (picked = folder)}>
          <Icon name="folder" />{folder || texts.rootFolder(root)}
        </button>
      {/each}
    </div>
    <div class="actions">
      <button value="">{texts.cancel}</button>
      <button class="primary" value="ok" disabled={chosen === undefined}>{texts.move}</button>
    </div>
  </form>
</dialog>

<style>
  .list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 40vh;
    overflow: auto;
    margin-top: 8px;
  }
  .list button {
    display: flex;
    flex: none;
    justify-content: flex-start;
    align-items: center;
    gap: 8px;
    font-weight: 400;
    background: none;
    overflow-wrap: anywhere;
    text-align: left;
  }
  .list button[aria-pressed='true'] {
    background: var(--raise);
  }
  .list :global(svg) {
    width: 14px;
    height: 14px;
    flex: none;
  }
</style>
