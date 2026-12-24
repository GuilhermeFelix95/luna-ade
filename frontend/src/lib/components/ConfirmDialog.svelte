<script lang="ts">
  import { texts } from '../texts.ts';

  let {
    title,
    body,
    detail = '',
    warnings = [],
    confirm,
    cancellable = true,
    onanswer,
  }: {
    title: string;
    body: string;
    detail?: string;
    warnings?: string[];
    confirm: string;
    cancellable?: boolean;
    onanswer: (confirmed: boolean) => void;
  } = $props();

  let dialog: HTMLDialogElement;
  $effect(() => dialog.showModal());
</script>

<!-- Escape closes the dialog, which counts as "no". -->
<dialog bind:this={dialog} onclose={() => onanswer(dialog.returnValue === 'ok')}>
  <form method="dialog">
    <h2>{title}</h2>
    {#if detail}<p class="detail">{detail}</p>{/if}
    <p>{body}</p>
    {#each warnings as warning (warning)}<p class="warning">{warning}</p>{/each}
    <div class="actions">
      {#if cancellable}<button value="">{texts.cancel}</button>{/if}
      <button class="primary" value="ok">{confirm}</button>
    </div>
  </form>
</dialog>

<style>
  .warning {
    margin-top: 6px;
    color: var(--error);
  }
</style>
