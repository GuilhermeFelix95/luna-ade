<script lang="ts">
  import { Sessions } from '../../../bindings/luna/internal/app';
  import type { FirstCommit } from '../../../bindings/luna/internal/services';
  import { texts } from '../texts.ts';
  import { errorText } from '../view.ts';

  // Confirms the only commit Luna makes on its own account, and makes it.
  let {
    projectId,
    moving, // the conversation goes to a copy right after
    onanswer,
  }: { projectId: string; moving: boolean; onanswer: (made: boolean) => void } = $props();

  let dialog: HTMLDialogElement;
  let preview = $state.raw<FirstCommit | null>(null);
  let failure = $state('');
  let working = $state(false);

  $effect(() => dialog.showModal());
  $effect(() => {
    Sessions.FirstCommitPreview(projectId).then(
      (value) => (preview = value),
      (error) => (failure = errorText(error)),
    );
  });

  const more = $derived(preview ? preview.total - (preview.files?.length ?? 0) : 0);

  async function make() {
    working = true;
    failure = '';
    try {
      await Sessions.CreateFirstCommit(projectId);
      dialog.close('ok');
    } catch (error) {
      failure = errorText(error);
    }
    working = false;
  }
</script>

<!-- Escape closes the dialog, which counts as "no". -->
<dialog bind:this={dialog} onclose={() => onanswer(dialog.returnValue === 'ok')}>
  <form method="dialog">
    <h2>{texts.firstTitle}</h2>
    <p>{texts.firstBody}</p>
    {#if preview}
      {#if preview.total}
        <pre>{preview.files?.join('\n')}{more > 0 ? `\n${texts.firstMore(more)}` : ''}</pre>
      {:else}
        <p>{texts.firstEmpty}</p>
      {/if}
      {#if preview.secrets?.length}
        <p class="warn">{texts.firstSecret(preview.secrets.join(', '))}</p>
      {/if}
    {/if}
    {#if failure}<p class="warn" role="alert">{failure}</p>{/if}
    <p class="muted">{texts.firstNote}{moving ? ` ${texts.firstMoves}` : ''}</p>
    <div class="actions">
      <button value="">{texts.cancel}</button>
      <button type="button" class="primary" disabled={!preview || working} onclick={make}>
        {moving ? texts.firstAndMove : texts.firstConfirm}
      </button>
    </div>
  </form>
</dialog>

<style>
  pre {
    max-height: 180px;
    overflow: auto;
  }
  .warn {
    color: var(--error);
  }
</style>
