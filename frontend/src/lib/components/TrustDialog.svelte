<script lang="ts">
  import { texts } from '../texts.ts';
  import { folderName } from '../view.ts';

  let { path, onanswer }: { path: string; onanswer: (trusted: boolean) => void } = $props();

  let dialog: HTMLDialogElement;
  $effect(() => dialog.showModal());
</script>

<!-- Escape closes the dialog, which counts as "no". -->
<dialog bind:this={dialog} onclose={() => onanswer(dialog.returnValue === 'trust')}>
  <form method="dialog">
    <h2>{texts.trustTitle(folderName(path))}</h2>
    <p class="path">{path}</p>
    <p>{texts.trustBody}</p>
    <div class="actions">
      <button value="">{texts.cancel}</button>
      <button class="primary" value="trust">{texts.trust}</button>
    </div>
  </form>
</dialog>

<style>
  dialog {
    margin: auto;
    width: 440px;
    padding: 18px;
    background: var(--panel);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  dialog::backdrop {
    background: #0009;
  }
  h2 {
    font-size: 14px;
    margin-bottom: 8px;
  }
  .path {
    color: var(--muted);
    overflow-wrap: anywhere;
    margin-bottom: 8px;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
    margin-top: 16px;
  }
</style>
