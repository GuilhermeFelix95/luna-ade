<script lang="ts">
  import { texts } from '../texts.ts';

  let {
    branch,
    remote,
    onanswer,
  }: {
    branch: string;
    remote: string;
    onanswer: (pr: { title: string; body: string } | null) => void;
  } = $props();

  let title = $state('');
  let body = $state('');
  let dialog: HTMLDialogElement;
  $effect(() => dialog.showModal());
</script>

<dialog
  bind:this={dialog}
  onclose={() => onanswer(dialog.returnValue === 'ok' ? { title, body } : null)}
>
  <form method="dialog">
    <h2>{texts.prHeading}</h2>
    <label>{texts.prTitle}<input bind:value={title} required /></label>
    <label>{texts.prBody}<textarea rows="4" bind:value={body}></textarea></label>
    <p class="muted">{texts.prFrom(branch, remote)}</p>
    <div class="actions">
      <button value="" formnovalidate>{texts.cancel}</button>
      <button class="primary" value="ok">{texts.openPR}</button>
    </div>
  </form>
</dialog>
