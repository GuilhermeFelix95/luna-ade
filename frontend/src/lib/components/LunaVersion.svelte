<script lang="ts">
  import { Self } from '../../../bindings/luna/internal/app';
  import { checkUpdates, downloadUpdate, luna } from '../selfupdate.svelte.ts';
  import { texts } from '../texts.ts';
  import Markdown from './Markdown.svelte';

  // The card stays behind the dialog: close it so the download is in sight.
  let { onupdate }: { onupdate: () => void } = $props();

  const offered = $derived(['found', 'downloading', 'ready'].includes(luna.step));

  function act() {
    if (!offered) return void checkUpdates();
    if (luna.manual) return void Self.OpenPage();
    onupdate();
    if (luna.step === 'found') void downloadUpdate();
    else luna.notice = true;
  }
</script>

<section>
  <h4>Luna</h4>
  <div class="line">
    <span>
      {luna.version ? texts.self.version(luna.version) : texts.self.local}
      {#if offered}· {texts.self.newer(luna.latest)}{/if}
    </span>
    <button
      class={{ primary: offered }}
      disabled={!luna.version || luna.step === 'checking'}
      onclick={act}
    >
      {#if luna.step === 'checking'}
        {texts.self.checking}
      {:else if offered}
        {luna.manual ? texts.self.openPage : texts.update}
      {:else}
        {texts.self.check}
      {/if}
    </button>
  </div>
  {#if !luna.version}
    <p class="note">{texts.self.never}</p>
  {:else if offered}
    {#if luna.notes}
      <div class="release-notes">
        <Markdown text={luna.notes} plain />
      </div>
    {:else}
      <p class="note">{texts.self.changes}</p>
    {/if}
  {:else if luna.step === 'failed'}
    <p class="note failure">{luna.error}</p>
  {:else}
    <p class="note">{luna.step === 'current' ? texts.self.upToDate : texts.self.onOpen}</p>
  {/if}
</section>

<style>
  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .line button {
    min-width: 176px;
  }
  .failure {
    color: var(--error);
  }
  .release-notes {
    margin-top: 12px;
    padding: 12px 14px;
    border-radius: 10px;
    background: var(--raise);
    box-shadow: inset 0 0 0 1px var(--line);
    max-height: 260px;
    overflow: auto;
  }
</style>
